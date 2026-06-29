import { useState, useCallback, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import mammoth from 'mammoth'
import jsPDF from 'jspdf'

/* ── Category + priority style maps ─────────────────────────────────────── */
const CAT_STYLE = {
  'Happy Path':  { bg: '#f0fdf4', border: '#22c55e', text: '#15803d', dot: '#16a34a' },
  'Negative':    { bg: '#fef2f2', border: '#ef4444', text: '#b91c1c', dot: '#dc2626' },
  'Edge Case':   { bg: '#fff7ed', border: '#f97316', text: '#c2410c', dot: '#ea580c' },
  'Security':    { bg: '#eff6ff', border: '#3b82f6', text: '#1d4ed8', dot: '#2563eb' },
  'Performance': { bg: '#faf5ff', border: '#a855f7', text: '#7e22ce', dot: '#9333ea' },
}

const PRI_COLOR = {
  'P0-Critical': '#dc2626',
  'P1-High':     '#ea580c',
  'P2-Medium':   '#d97706',
  'P3-Low':      '#16a34a',
}

/* ── Parse markdown response into structured test cases ──────────────────── */
function parseTestCases(text) {
  const cases = []
  const parts = text.split(/(?=### TC-\d+:)/)

  for (const part of parts) {
    const headerMatch = part.match(/### (TC-\d+):\s*(.+)/)
    if (!headerMatch) continue

    const get = (label) => {
      const m = part.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`))
      return m ? m[1].trim() : ''
    }

    const stepsBlock = part.match(/\*\*Steps:\*\*\n([\s\S]*?)(?=\n- \*\*[A-Za-z]|\n###|\n## |$)/)
    const steps = stepsBlock
      ? (stepsBlock[1].match(/\d+\.\s+.+/g) || []).map(s => s.replace(/^\d+\.\s+/, '').trim())
      : []

    cases.push({
      id:                 headerMatch[1],
      title:              headerMatch[2].trim(),
      category:           get('Category'),
      priority:           get('Priority'),
      preconditions:      get('Preconditions'),
      testData:           get('Test Data'),
      steps,
      expectedResult:     get('Expected Result'),
      automationCandidate: get('Automation Candidate'),
    })
  }
  return cases
}

function getCounts(cases) {
  return cases.reduce((acc, c) => {
    acc[c.category] = (acc[c.category] || 0) + 1
    return acc
  }, {})
}

/* ── Individual test case card ───────────────────────────────────────────── */
function TestCaseCard({ tc }) {
  const [open, setOpen] = useState(false)
  const cat   = CAT_STYLE[tc.category] || { bg: '#f8fafc', border: '#94a3b8', text: '#475569' }
  const priClr = PRI_COLOR[tc.priority] || '#64748b'
  const isAuto = tc.automationCandidate?.toLowerCase().startsWith('yes')

  return (
    <div className="tc-card" style={{ borderLeftColor: cat.border }}>
      <button className="tc-header" onClick={() => setOpen(o => !o)}>
        <div className="tc-header-left">
          <span className="tc-id" style={{ background: cat.bg, color: cat.text }}>{tc.id}</span>
          <span className="tc-title">{tc.title}</span>
        </div>
        <div className="tc-header-right">
          <span className="tc-badge" style={{ background: cat.bg, color: cat.text, borderColor: cat.border }}>
            {tc.category}
          </span>
          <span className="tc-pri" style={{ color: priClr }}>{tc.priority}</span>
          {isAuto && <span className="tc-auto">⚡ Auto</span>}
          <span className="tc-chevron">{open ? '▲' : '▼'}</span>
        </div>
      </button>

      {open && (
        <div className="tc-body">
          {tc.preconditions && (
            <div className="tc-field">
              <div className="tc-field-label">Preconditions</div>
              <div className="tc-field-val">{tc.preconditions}</div>
            </div>
          )}
          {tc.testData && (
            <div className="tc-field">
              <div className="tc-field-label">Test Data</div>
              <div className="tc-field-val">{tc.testData}</div>
            </div>
          )}
          {tc.steps.length > 0 && (
            <div className="tc-field">
              <div className="tc-field-label">Steps</div>
              <ol className="tc-steps">
                {tc.steps.map((s, i) => <li key={i}>{s}</li>)}
              </ol>
            </div>
          )}
          {tc.expectedResult && (
            <div className="tc-field tc-expected">
              <div className="tc-field-label">Expected Result</div>
              <div className="tc-field-val">{tc.expectedResult}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Main App ────────────────────────────────────────────────────────────── */
export default function App() {
  const [file,        setFile]        = useState(null)
  const [payload,     setPayload]     = useState(null)
  const [dragging,    setDragging]    = useState(false)
  const [loading,     setLoading]     = useState(false)
  const [error,       setError]       = useState(null)
  const [result,      setResult]      = useState(null)
  const [filter,      setFilter]      = useState('All')
  const [showRaw,     setShowRaw]     = useState(false)
  const [pdfLoading,  setPdfLoading]  = useState(false)
  const inputRef = useRef(null)

  /* File loading */
  const loadFile = useCallback((f) => {
    if (!f) return
    const name = f.name.toLowerCase()
    const isJson = name.endsWith('.json')
    const isWord = name.endsWith('.docx') || name.endsWith('.doc')
    if (!isJson && !isWord) { setError('Please select a .json, .docx, or .doc file'); return }

    setFile(f); setError(null); setResult(null); setFilter('All')
    const reader = new FileReader()

    if (isJson) {
      reader.onload = (e) => {
        try {
          const data = JSON.parse(e.target.result)
          if (!data.input_value) throw new Error('JSON must have an "input_value" field')
          setPayload(data)
        } catch (err) {
          setError(`Invalid JSON: ${err.message}`)
          setFile(null)
        }
      }
      reader.readAsText(f)
    } else {
      reader.onload = async (e) => {
        try {
          const result = await mammoth.extractRawText({ arrayBuffer: e.target.result })
          const text = result.value.trim()
          if (!text) throw new Error('Word document appears to be empty')
          const sessionId = f.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9]/gi, '-').toLowerCase()
          setPayload({
            output_type: 'chat',
            input_type:  'chat',
            session_id:  sessionId,
            input_value: text,
          })
        } catch (err) {
          setError(`Could not read Word file: ${err.message}`)
          setFile(null)
        }
      }
      reader.readAsArrayBuffer(f)
    }
  }, [])

  const handleDrop = useCallback((e) => {
    e.preventDefault(); setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f) loadFile(f)
  }, [loadFile])

  /* API call */
  const handleGenerate = async () => {
    if (!payload) return
    setLoading(true); setError(null); setResult(null)
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id:  payload.session_id || `tc-${Date.now()}`,
          input_value: payload.input_value,
        }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      if (!data.text) throw new Error('Empty response from Langflow — check if the flow is running')
      const testCases = parseTestCases(data.text)
      setResult({ text: data.text, usage: data.usage, testCases })
      setFilter('All')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  /* Clear everything */
  const handleClear = () => {
    setFile(null); setPayload(null); setResult(null)
    setError(null); setFilter('All'); setShowRaw(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  /* Download PDF */
  const handleDownloadPDF = () => {
    if (!result) return
    setPdfLoading(true)
    try {
      const pdf    = new jsPDF('p', 'mm', 'a4')
      const M      = 14          // left/right margin
      const PW     = 210         // page width mm
      const CW     = PW - M * 2  // content width
      const PH     = 297
      let y = M

      const checkPage = (needed = 10) => {
        if (y + needed > PH - M) { pdf.addPage(); y = M }
      }

      const writeText = (text, size, style, color = [0, 0, 0], indent = 0) => {
        pdf.setFontSize(size)
        pdf.setFont('helvetica', style)
        pdf.setTextColor(...color)
        const lines = pdf.splitTextToSize(text, CW - indent)
        checkPage(lines.length * (size * 0.35 + 1))
        pdf.text(lines, M + indent, y)
        y += lines.length * (size * 0.38) + 1.5
      }

      // ── Cover block ────────────────────────────────────────────────
      pdf.setFillColor(30, 27, 75)
      pdf.rect(0, 0, PW, 38, 'F')
      pdf.setFontSize(20); pdf.setFont('helvetica', 'bold')
      pdf.setTextColor(255, 255, 255)
      pdf.text('AI Test Case Report', M, 16)
      pdf.setFontSize(9); pdf.setFont('helvetica', 'normal')
      pdf.setTextColor(199, 210, 254)
      pdf.text(`Generated: ${new Date().toLocaleString()}   |   Total: ${result.testCases.length} test cases`, M, 24)
      if (file?.name) pdf.text(`Source file: ${file.name}`, M, 30)
      y = 46

      // ── Summary table ──────────────────────────────────────────────
      writeText('Coverage Summary', 12, 'bold', [30, 27, 75])
      const counts2 = getCounts(result.testCases)
      const colX = [M, M+45, M+75, M+105, M+140, M+170]
      const cats  = ['Happy Path', 'Negative', 'Edge Case', 'Security', 'Performance']
      pdf.setFontSize(8); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(100, 100, 100)
      pdf.text('Category',    colX[0], y); pdf.text('Count', colX[1], y)
      y += 5
      pdf.setDrawColor(220); pdf.line(M, y, PW - M, y); y += 3
      pdf.setFont('helvetica', 'normal'); pdf.setTextColor(0)
      for (const cat of cats) {
        if (!counts2[cat]) continue
        pdf.text(cat,                    colX[0], y)
        pdf.text(String(counts2[cat]),   colX[1], y)
        y += 5
      }
      const autoCount2 = result.testCases.filter(tc => tc.automationCandidate?.toLowerCase().startsWith('yes')).length
      pdf.setFont('helvetica', 'bold')
      pdf.text('Total', colX[0], y); pdf.text(String(result.testCases.length), colX[1], y); y += 4
      if (result.usage) {
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(120)
        pdf.text(`Tokens used: ${result.usage.total_tokens?.toLocaleString()} (${result.usage.input_tokens} in / ${result.usage.output_tokens} out)   |   Automatable: ${autoCount2}/${result.testCases.length}`, M, y)
        y += 4
      }
      y += 4
      pdf.setDrawColor(180); pdf.line(M, y, PW - M, y); y += 8

      // ── Test cases ─────────────────────────────────────────────────
      for (const tc of result.testCases) {
        checkPage(24)

        // TC header bar
        pdf.setFillColor(245, 245, 255)
        pdf.roundedRect(M, y - 4, CW, 12, 2, 2, 'F')
        pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor(30, 27, 75)
        pdf.text(`${tc.id}: ${tc.title}`, M + 3, y + 4)
        y += 12

        // Metadata row
        pdf.setFontSize(8); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(80, 80, 80)
        pdf.text(`Category: ${tc.category || '—'}   Priority: ${tc.priority || '—'}   Automation: ${tc.automationCandidate?.startsWith('Yes') ? 'Yes ⚡' : 'No'}`, M + 3, y)
        y += 6

        if (tc.preconditions) {
          writeText(`Preconditions: ${tc.preconditions}`, 8, 'normal', [60, 60, 60], 3)
        }
        if (tc.testData) {
          writeText(`Test Data: ${tc.testData}`, 8, 'normal', [60, 60, 60], 3)
        }
        if (tc.steps.length) {
          writeText('Steps:', 8, 'bold', [0, 0, 0], 3)
          tc.steps.forEach((s, i) => writeText(`${i + 1}. ${s}`, 8, 'normal', [60, 60, 60], 8))
        }
        if (tc.expectedResult) {
          writeText('Expected Result:', 8, 'bold', [0, 0, 0], 3)
          writeText(tc.expectedResult, 8, 'normal', [20, 100, 40], 8)
        }

        y += 4
        pdf.setDrawColor(225); pdf.line(M, y, PW - M, y); y += 6
      }

      // ── Footer on every page ───────────────────────────────────────
      const totalPages = pdf.getNumberOfPages()
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p)
        pdf.setFontSize(7.5); pdf.setFont('helvetica', 'normal'); pdf.setTextColor(160)
        pdf.text(`AI Test Case Generator  •  Page ${p} of ${totalPages}`, M, PH - 6)
      }

      pdf.save(`test-cases-${new Date().toISOString().slice(0, 10)}.pdf`)
    } finally {
      setPdfLoading(false)
    }
  }

  /* Computed */
  const counts    = result ? getCounts(result.testCases) : {}
  const allCats   = Object.keys(counts)
  const filtered  = result?.testCases.filter(tc => filter === 'All' || tc.category === filter) || []
  const autoCount = result?.testCases.filter(tc => tc.automationCandidate?.toLowerCase().startsWith('yes')).length || 0
  const storyText = payload?.input_value || ''

  return (
    <div className="app">

      {/* Header */}
      <header className="app-header">
        <div className="header-inner">
          <span className="header-icon">🧪</span>
          <div>
            <h1>AI Test Case Generator</h1>
            <p>Upload a user story JSON → AI generates ISTQB-structured test cases via Groq LLM</p>
          </div>
          <div className="header-badges">
            <span className="hbadge">Langflow</span>
            <span className="hbadge">Groq LLM</span>
            <span className="hbadge">ISTQB</span>
          </div>
        </div>
      </header>

      <main className="app-main">

        {/* Upload card */}
        <div className="card">
          <div
            className={`drop-zone${dragging ? ' dragging' : ''}${file ? ' has-file' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
          >
            <input ref={inputRef} type="file" accept=".json,.docx,.doc" hidden
              onChange={e => loadFile(e.target.files[0])} />
            {file ? (
              <>
                <div className="drop-icon">📄</div>
                <div className="drop-filename">{file.name}</div>
                <div className="drop-sub">Click to change file</div>
              </>
            ) : (
              <>
                <div className="drop-icon">📂</div>
                <div className="drop-text">Drop user story file here</div>
                <div className="drop-sub">or click to browse — supports <code>.json</code> <code>.docx</code> <code>.doc</code></div>
              </>
            )}
          </div>

          {/* Story preview */}
          {storyText && (
            <div className="story-preview">
              <div className="preview-label">User Story Preview</div>
              <div className="preview-text">
                {storyText.length > 400 ? storyText.slice(0, 400) + '…' : storyText}
              </div>
            </div>
          )}

          {error && <div className="alert-error">⚠ {error}</div>}

          <div className="action-row">
            <button
              className={`btn-generate${loading ? ' loading' : ''}`}
              onClick={handleGenerate}
              disabled={!payload || loading}
            >
              {loading
                ? <><span className="spinner" /> Generating test cases…</>
                : '⚡ Generate Test Cases'}
            </button>
            {(file || result) && (
              <button className="btn-clear" onClick={handleClear} disabled={loading}>
                ✕ Clear
              </button>
            )}
          </div>
          {loading && <p className="loading-hint">Calling Langflow → Groq LLM — usually 5–20 seconds</p>}
        </div>

        {/* Results */}
        {result && (
          <div className="results-area">

            {/* Results toolbar */}
            <div className="results-toolbar">
              <span className="results-title">
                Generated {result.testCases.length} test cases
                {file?.name && <span className="results-source"> from <code>{file.name}</code></span>}
              </span>
              <button
                className={`btn-pdf${pdfLoading ? ' loading' : ''}`}
                onClick={handleDownloadPDF}
                disabled={pdfLoading}
              >
                {pdfLoading ? <><span className="spinner" /> Generating PDF…</> : '⬇ Download PDF'}
              </button>
            </div>

            {/* Stats row */}
            <div className="stats-row">
              <div className="stat-box stat-total">
                <div className="stat-num">{result.testCases.length}</div>
                <div className="stat-lbl">Total TCs</div>
              </div>
              {allCats.map(cat => {
                const s = CAT_STYLE[cat] || {}
                return (
                  <div key={cat} className="stat-box"
                    style={{ background: s.bg, borderColor: s.border, color: s.text }}>
                    <div className="stat-num">{counts[cat]}</div>
                    <div className="stat-lbl">{cat}</div>
                  </div>
                )
              })}
              <div className="stat-box stat-auto">
                <div className="stat-num">{autoCount}</div>
                <div className="stat-lbl">Automatable</div>
              </div>
              {result.usage && (
                <div className="stat-box stat-tokens">
                  <div className="stat-num stat-num--sm">{result.usage.total_tokens?.toLocaleString()}</div>
                  <div className="stat-lbl">Tokens</div>
                </div>
              )}
            </div>

            {/* Filter tabs */}
            <div className="filter-tabs">
              <button
                className={`ftab${filter === 'All' ? ' active' : ''}`}
                onClick={() => setFilter('All')}>
                All ({result.testCases.length})
              </button>
              {allCats.map(cat => {
                const s = CAT_STYLE[cat] || {}
                return (
                  <button key={cat}
                    className={`ftab${filter === cat ? ' active' : ''}`}
                    style={filter === cat ? { background: s.bg, color: s.text, borderColor: s.border } : {}}
                    onClick={() => setFilter(cat)}>
                    {cat} ({counts[cat]})
                  </button>
                )
              })}
            </div>

            {/* Test case cards */}
            <div className="tc-list">
              {filtered.length === 0
                ? <p className="empty">No test cases in this category.</p>
                : filtered.map(tc => <TestCaseCard key={tc.id} tc={tc} />)
              }
            </div>

            {/* Raw output toggle */}
            <div className="card raw-card">
              <button className="raw-toggle" onClick={() => setShowRaw(o => !o)}>
                {showRaw ? '▲' : '▼'} Full AI Response (markdown)
                {result.usage && (
                  <span className="raw-usage">
                    {result.usage.input_tokens} in + {result.usage.output_tokens} out = {result.usage.total_tokens} tokens
                  </span>
                )}
              </button>
              {showRaw && (
                <div className="raw-content">
                  <ReactMarkdown>{result.text}</ReactMarkdown>
                </div>
              )}
            </div>

          </div>
        )}

        {/* Empty state */}
        {!result && !loading && (
          <div className="empty-state">
            <div className="empty-icon">📋</div>
            <p>Upload a JSON or Word file and click <strong>Generate Test Cases</strong> to get started</p>
            <div className="empty-example">
              <div className="empty-example-title">Expected JSON format:</div>
              <pre>{`{
  "output_type": "chat",
  "input_type": "chat",
  "session_id": "login-001",
  "input_value": "User Story: As a user, I want to..."
}`}</pre>
            </div>
          </div>
        )}

      </main>
    </div>
  )
}
