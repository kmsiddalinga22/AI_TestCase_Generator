import express from 'express'
import cors    from 'cors'
import dotenv  from 'dotenv'

dotenv.config()

const app  = express()
const PORT = process.env.PORT || 3004

app.use(cors())
app.use(express.json({ limit: '5mb' }))

const LANGFLOW_BASE    = process.env.LANGFLOW_BASE    || 'http://localhost:7860'
const FLOW_ID          = process.env.FLOW_ID          || '348faf57-0848-417d-998e-ea65bc819fd3'
const LANGFLOW_API_KEY = process.env.LANGFLOW_API_KEY || ''

app.post('/api/generate', async (req, res) => {
  const { input_value } = req.body
  if (!input_value) return res.status(400).json({ error: 'input_value is required' })

  // Always use a unique session_id so Langflow never carries over history from a
  // previous run — reusing the same session causes the LLM to build on old context
  // and produce different TC numbering / content each time.
  const session_id = `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

  const headers = { 'Content-Type': 'application/json' }
  if (LANGFLOW_API_KEY) headers['x-api-key'] = LANGFLOW_API_KEY

  try {
    const upstream = await fetch(
      `${LANGFLOW_BASE}/api/v1/run/${FLOW_ID}?stream=false`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          output_type: 'chat',
          input_type:  'chat',
          session_id,
          input_value,
        }),
      }
    )

    if (!upstream.ok) {
      const errText = await upstream.text()
      return res.status(upstream.status).json({ error: `Langflow error ${upstream.status}: ${errText.slice(0, 200)}` })
    }

    const data  = await upstream.json()
    const text  = data?.outputs?.[0]?.outputs?.[0]?.results?.message?.text || ''
    const usage = data?.outputs?.[0]?.outputs?.[0]?.results?.message?.data?.properties?.usage || null

    res.json({ text, usage })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

app.listen(PORT, () => {
  console.log(`Backend  → http://localhost:${PORT}`)
  console.log(`Flow ID  → ${FLOW_ID}`)
  console.log(`Langflow → ${LANGFLOW_BASE}`)
})
