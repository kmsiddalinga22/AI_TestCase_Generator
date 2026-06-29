# AI TestCase Generator

> Generate structured, ISTQB-aligned test cases from user stories in seconds — powered by **Langflow + Groq**.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?logo=vite&logoColor=white)
![Langflow](https://img.shields.io/badge/Langflow-local-FF6B6B)
![Groq](https://img.shields.io/badge/Groq-LLM-F55036?logo=groq)

---

## What It Does

Upload a user story (`.json` or `.docx`) and an LLM (Groq, orchestrated via Langflow) reads your acceptance criteria and generates structured test cases covering Happy Path, Negative, Edge Case, Security, and Performance scenarios — each with preconditions, test data, numbered steps, expected results, and an automation candidacy flag.

No prompt engineering required on your end. The AI is pre-configured via a Langflow flow (`QA_API_Tester_Flow.json`) to produce consistent, ISTQB-aligned output every time.

Results render as expandable cards in the browser, filterable by category and priority (P0–P3), and exportable as a PDF report.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        BROWSER (React UI)                       │
│  Drop .json/.docx → Parse → Click "Generate" → View Cards+PDF  │
└────────────────────────┬────────────────────────────────────────┘
                         │ POST /api/generate  { input_value }
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│              Express Server  (localhost:3004)                    │
│  Adds unique session_id → Proxies request to Langflow           │
└────────────────────────┬────────────────────────────────────────┘
                         │ POST /api/v1/run/{FLOW_ID}?stream=false
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│           Langflow  (localhost:7860)                             │
│  Prompt chain → Groq LLM → Structured Markdown response         │
└────────────────────────┬────────────────────────────────────────┘
                         │ Markdown text (### TC-001: ...)
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│         App.jsx  — parseTestCases() regex parser                │
│  Markdown → Array of TC objects → Expandable cards + PDF        │
└─────────────────────────────────────────────────────────────────┘
```

**Key ports:**
| Service       | Port  |
|---------------|-------|
| Vite (React)  | 5174  |
| Express API   | 3004  |
| Langflow      | 7860  |

**Langflow canvas — visual representation of the prompt chain:**

![Langflow Diagram](ScreenShot/LangFlow_Diagram.png)

---

## AI Integration

This section is the most important for team members adopting this tool. Understanding these pieces will help you debug, extend, or swap components.

### 1. Why Langflow?

Langflow is a **local, no-code LLM orchestration platform**. It runs as a web server on your machine (`:7860`) and lets you build prompt chains visually. The advantage for this project:

- The entire prompt engineering lives **inside Langflow**, not in the app code.
- You can swap Groq for another LLM (Ollama, OpenAI, Anthropic) by reconfiguring the Langflow flow — zero app code changes needed.
- The flow definition is version-controlled as `QA_API_Tester_Flow.json` — import it and the whole prompt chain is restored.

### 2. Why Groq?

Groq provides **fast LLM inference** with a generous free tier. It is connected inside the Langflow flow as the inference provider. The app code never calls Groq directly — it only calls Langflow, which in turn calls Groq.

### 3. How the API Call Works

The Express server (`server.js:17–56`) receives `input_value` (the user story text) and forwards it to Langflow:

```javascript
// server.js — the core AI call
const upstream = await fetch(
  `${LANGFLOW_BASE}/api/v1/run/${FLOW_ID}?stream=false`,
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': LANGFLOW_API_KEY,   // Optional: required if Langflow auth is enabled
    },
    body: JSON.stringify({
      output_type: 'chat',
      input_type:  'chat',
      session_id,    // Unique per request — see Session ID Pattern below
      input_value,   // The user story text
    }),
  }
)
```

Langflow returns a JSON envelope. The actual text is extracted from:
```
response.outputs[0].outputs[0].results.message.text
```

### 4. Session ID Pattern — Critical Design Decision

```javascript
const session_id = `tc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
```

Every single request generates a **brand-new, unique session ID**. This is intentional and important.

**Why?** Langflow maintains conversation history per `session_id`. If the same session ID were reused, Langflow would treat each new request as a continuation of the previous conversation — the LLM would build on old context and produce inconsistent TC numbering, duplicate cases, or garbled output. A fresh session ID gives the LLM a clean slate every time.

### 5. Response Parsing

Langflow/Groq responds with structured **Markdown**. The `parseTestCases()` function in `App.jsx:23–54` converts it to an array of objects using regex:

```
### TC-001: User successfully logs in with valid credentials
**Category:** Happy Path
**Priority:** P1-High
**Preconditions:** User account exists and is active
**Test Data:** email=test@example.com, password=Test@123
**Steps:**
1. Open login page
2. Enter valid email
3. Enter valid password
4. Click "Login"
**Expected Result:** User redirected to dashboard
**Automation Candidate:** Yes — deterministic, no CAPTCHA
```

The parser splits on `### TC-\d+:` boundaries and uses named-field regex for each property. If a field is missing the parser returns an empty string (no crash).

### 6. Supported Test Case Categories

The UI groups test cases by these categories, each with a distinct colour:

| Category    | Colour  | Description                          |
|-------------|---------|--------------------------------------|
| Happy Path  | Green   | Core success scenarios               |
| Negative    | Red     | Invalid input, error states          |
| Edge Case   | Orange  | Boundary conditions, limits          |
| Security    | Blue    | Auth, injection, access control      |
| Performance | Purple  | Load, timeout, concurrency           |

---

## Prerequisites

Before you start, make sure you have:

| Requirement         | Version    | Notes                                                        |
|---------------------|------------|--------------------------------------------------------------|
| Node.js             | 18+        | `node -v` to verify                                          |
| npm                 | 9+         | Included with Node.js                                        |
| Python              | 3.10+      | Required to run Langflow                                     |
| Langflow            | Latest     | `pip install langflow` — runs locally on `:7860`             |
| Groq API Key        | Free tier  | Sign up at [console.groq.com](https://console.groq.com)      |

---

## Installation

```bash
# 1. Clone / navigate to the project
cd c:\Siddu\AITesterBlueprint3x-main\TestResult_Analyzer\AI_TestCase_Generator

# 2. Install Node dependencies
npm install
```

---

## Configuration

Create a `.env` file in the project root by copying the example:

```bash
copy .env.example .env
```

Then edit `.env` with your values:

```env
LANGFLOW_BASE=http://localhost:7860
FLOW_ID=348faf57-0848-417d-998e-ea65bc819fd3
LANGFLOW_API_KEY=your-langflow-api-key-here
```

| Variable          | Description                                                                                  |
|-------------------|----------------------------------------------------------------------------------------------|
| `LANGFLOW_BASE`   | URL where Langflow is running. Default: `http://localhost:7860`. Change if on a remote host. |
| `FLOW_ID`         | The UUID of your imported Langflow flow. Copy it from the Langflow UI URL after importing.   |
| `LANGFLOW_API_KEY`| API key generated in Langflow → Settings → API Keys. Leave empty if auth is disabled.        |

---

## Langflow Setup

This step imports the pre-built prompt chain into Langflow so the AI knows how to generate test cases.

**Step 1 — Install and start Langflow:**

```bash
pip install langflow
langflow run
# Langflow starts at http://localhost:7860
```

**Step 2 — Import the flow:**

1. Open [http://localhost:7860](http://localhost:7860) in your browser
2. Click **"New Flow"** → **"Import"** (or drag-and-drop)
3. Select the file `QA_API_Tester_Flow.json` from this project folder
4. The flow opens in the canvas — you'll see the prompt chain components

**Step 3 — Add your Groq API key inside the flow:**

1. In the flow canvas, find the **Groq** component
2. Click it and paste your Groq API key into the API Key field
3. Click **Save**

**Step 4 — Get the Flow ID:**

1. Look at the URL after opening the flow — it contains the Flow ID:
   `http://localhost:7860/flow/348faf57-0848-417d-998e-ea65bc819fd3`
2. Copy the UUID and paste it into `FLOW_ID` in your `.env`

**Step 5 — Generate a Langflow API Key (optional but recommended):**

1. In Langflow, go to **Settings → API Keys**
2. Click **"Create API Key"**, copy it
3. Paste into `LANGFLOW_API_KEY` in your `.env`

> **Note:** If you skip Step 5, the app still works — the `x-api-key` header is only sent when `LANGFLOW_API_KEY` is set.

---

## Running Locally

```bash
npm run dev
```

This starts two processes in parallel:
- **Express API server** → [http://localhost:3004](http://localhost:3004) (handles `/api/generate`)
- **Vite dev server** → [http://localhost:5174](http://localhost:5174) (serves the React UI with HMR)

Open [http://localhost:5174](http://localhost:5174) in your browser.

**Production build:**
```bash
npm run build     # Outputs to ./dist
npm run preview   # Preview the production build locally
```

---

## Using the App

**App UI:**

![UI Screenshot](ScreenShot/TestCase_Generator_UI.png)

**Step 1 — Upload a user story**
- Drag-and-drop a `.json` or `.docx` file onto the upload area, or click to browse
- For `.json` files: the file must have an `input_value` field (see Input Format below)
- For `.docx` files: any Word document with user story text — mammoth extracts the raw text automatically

**Step 2 — Generate**
- Click the **"⚡ Generate Test Cases"** button
- Wait 5–20 seconds while Langflow processes the story through Groq
- A loading indicator shows while the AI is working

**Step 3 — Review test cases**
- Test cases appear as expandable cards, grouped and colour-coded by category
- Click any card to expand it and see: Preconditions, Test Data, Steps, Expected Result, Automation Candidate
- Use the **category filter buttons** at the top to show only Happy Path, Negative, Edge Case, etc.

**Step 4 — Export**
- Click **"⬇ Download PDF"** to generate a formatted PDF report of all test cases
- Click **"Raw Markdown"** toggle to see the unprocessed LLM response

---

## Input Format

### JSON format (`.json`)

The JSON file must contain an `input_value` field with the user story text. All other fields are optional.

```json
{
  "output_type": "chat",
  "input_type": "chat",
  "session_id": "login-001",
  "input_value": "User Story: As a registered user, I want to log in to my account so that I can access my personal data and order history.\n\nAcceptance Criteria:\n- User can log in with email and password\n- Password field is masked\n- Show error for invalid credentials\n- Lock account after 5 failed attempts\n- Redirect to dashboard on success\n- Remember me option persists session for 30 days"
}
```

> **Tip:** The `session_id` in the JSON file is **ignored** by the backend — the server always generates a new unique session ID per request. You can include it for documentation purposes only.

### Word document format (`.docx` / `.doc`)

Any Word document containing your user story. The app extracts the raw text using [mammoth](https://github.com/mwilliamson/mammoth.js). Paste your user story text directly — no special formatting required.

### Recommended input structure

For best AI output, include these elements in `input_value`:

```
User Story: As a [role], I want to [action] so that [benefit].

Acceptance Criteria:
- [criterion 1]
- [criterion 2]
- [criterion 3]
```

The more detailed your acceptance criteria, the more specific and accurate the generated test cases.

---

## Output Format

Each test case object has this structure:

```
### TC-001: User successfully logs in with valid credentials
**Category:** Happy Path
**Priority:** P1-High
**Preconditions:** User account exists and is active; application is accessible
**Test Data:** email=test@example.com, password=Test@123
**Steps:**
1. Open the application login page
2. Enter valid email address in the Email field
3. Enter valid password in the Password field
4. Click the "Login" button
**Expected Result:** User is successfully authenticated and redirected to the dashboard
**Automation Candidate:** Yes — deterministic inputs and outputs, no CAPTCHA
```

| Field                 | Description                                                          |
|-----------------------|----------------------------------------------------------------------|
| `TC-NNN`              | Sequential test case ID                                              |
| `Category`            | One of: Happy Path, Negative, Edge Case, Security, Performance       |
| `Priority`            | P0-Critical, P1-High, P2-Medium, or P3-Low                          |
| `Preconditions`       | What must be true before the test runs                               |
| `Test Data`           | Specific values to use (emails, passwords, amounts, etc.)            |
| `Steps`               | Numbered action steps                                                |
| `Expected Result`     | What should happen after the steps are completed                     |
| `Automation Candidate`| Yes/No and brief reason — helps prioritise automation effort         |

---

## Sample Files

### Input Stories (`sample_stories/`)

Ready-to-use input files — drag any of these into the app to verify your setup before testing with your own stories.

| File                        | Format | User Story                                     | Acceptance Criteria Count |
|-----------------------------|--------|------------------------------------------------|---------------------------|
| `login_story.json`          | JSON   | Registered user login with email + password    | 6 (mask password, lockout after 5 fails, remember me, etc.) |
| `shopping_cart_story.json`  | JSON   | Customer adds/updates/removes items from cart  | 9 (quantity limits, guest expiry, promo codes, free shipping threshold, etc.) |
| `Shopping_Cart.docx`        | DOCX   | Same shopping cart story as a Word document    | Demonstrates DOCX upload path with mammoth text extraction |

**Tip:** Open `login_story.json` and `shopping_cart_story.json` in a text editor to understand the expected `input_value` format before writing your own.

### Screenshots (`ScreenShot/`)

| File                        | What it shows                                                            |
|-----------------------------|--------------------------------------------------------------------------|
| `TestCase_Generator_UI.png` | The React UI — file upload area, generated test case cards, filter tabs, PDF download button |
| `LangFlow_Diagram.png`      | The Langflow canvas showing the complete prompt chain: Chat Input → Prompt Template → Groq LLM → Chat Output |

### Generated PDF Samples (`TestResults_Sample/`)

These are real exported PDFs from the tool — open them to see exactly what your team will receive as output.

| File                                       | Source Story           | What it demonstrates                        |
|--------------------------------------------|------------------------|---------------------------------------------|
| `test-cases-2026-06-28_loginStory.pdf`     | `login_story.json`     | Happy Path + Negative + Security test cases for login |
| `test-cases-2026-06-28-shoppingcart.pdf`   | `shopping_cart_story.json` | Edge Case + Performance + Happy Path TCs for cart |

---

## API Reference (Postman)

The file `UserStory_TestCase_Postman.json` is a ready-to-import Postman collection for testing the Express API directly — useful for CI/CD pipelines or scripted batch generation.

**Import and use:**
1. Open Postman → **Import** → select `UserStory_TestCase_Postman.json`
2. Set the `base_url` collection variable to `http://localhost:3004`
3. Run the **"Generate Test Cases"** request with your user story in the body

**Manual curl example:**
```bash
curl -X POST http://localhost:3004/api/generate \
  -H "Content-Type: application/json" \
  -d '{
    "input_value": "User Story: As a user, I want to reset my password...\n\nAcceptance Criteria:\n- User enters email\n- Receives reset link\n- Link expires in 24 hours"
  }'
```

**Success response:**
```json
{
  "text": "### TC-001: ...\n### TC-002: ...",
  "usage": { "input_tokens": 312, "output_tokens": 1024 }
}
```

---

## Project Structure

```
AI_TestCase_Generator/
│
├── src/
│   ├── main.jsx              # React entry point
│   ├── App.jsx               # Main component: file upload, API call, card rendering, PDF export
│   └── App.css               # Component styles
│
├── sample_stories/
│   ├── login_story.json      # Sample input: login user story
│   ├── shopping_cart_story.json  # Sample input: shopping cart
│   └── Shopping_Cart.docx    # Same story as Word document
│
├── TestResults_Sample/       # Example PDF outputs for reference
├── ScreenShot/               # UI and Langflow diagram screenshots
│
├── server.js                 # Express backend — proxies /api/generate → Langflow
├── vite.config.js            # Vite config (proxies /api/* to Express in dev mode)
├── index.html                # HTML shell
├── package.json              # Dependencies and dev scripts
│
├── QA_API_Tester_Flow.json   # Langflow flow definition — import this into Langflow
├── UserStory_TestCase_Postman.json  # Postman collection for API testing
│
├── .env                      # Your local config (not in git)
└── .env.example              # Config template — copy to .env
```

---

## Team Adoption Checklist

Follow these steps in order when setting up the tool for the first time:

- [ ] **1. Install Node.js 18+** — verify with `node -v`
- [ ] **2. Install Python 3.10+** — verify with `python --version`
- [ ] **3. Install Langflow** — `pip install langflow`
- [ ] **4. Get a Groq API key** — free signup at [console.groq.com](https://console.groq.com)
- [ ] **5. Clone/download the project** and navigate to `AI_TestCase_Generator/`
- [ ] **6. Install Node dependencies** — `npm install`
- [ ] **7. Start Langflow** — `langflow run` (keep this terminal open)
- [ ] **8. Import the flow** — open [localhost:7860](http://localhost:7860), import `QA_API_Tester_Flow.json`
- [ ] **9. Add Groq key inside the Langflow flow** — click the Groq component, paste your key, save
- [ ] **10. Copy Flow ID from the URL** — `http://localhost:7860/flow/<YOUR-FLOW-ID>`
- [ ] **11. Configure `.env`** — copy `.env.example` to `.env`, fill in `FLOW_ID` and `LANGFLOW_API_KEY`
- [ ] **12. Start the app** — `npm run dev` in a second terminal
- [ ] **13. Open the UI** — [http://localhost:5174](http://localhost:5174)
- [ ] **14. Test with a sample** — drag in `sample_stories/login_story.json`, click Generate
- [ ] **15. Generate from a real story** — create a `.json` with your own user story and acceptance criteria

---

## Troubleshooting

### 1. "Empty response from Langflow — check if the flow is running"

**Cause:** Langflow is not running or the flow is not deployed.

**Fix:**
- Make sure `langflow run` is active in a terminal — check [http://localhost:7860](http://localhost:7860) in your browser
- Open the flow in Langflow and click **"Run"** or **"Deploy"** to ensure it's active

---

### 2. "Langflow error 404" or "Cannot find flow"

**Cause:** `FLOW_ID` in `.env` does not match the imported flow.

**Fix:**
- Open your flow in Langflow
- Copy the UUID from the URL: `http://localhost:7860/flow/YOUR-UUID-HERE`
- Paste it as `FLOW_ID` in `.env`
- Restart the Express server (`Ctrl+C` then `npm run dev`)

---

### 3. "Langflow error 401" / authentication error

**Cause:** `LANGFLOW_API_KEY` is set but incorrect.

**Fix:**
- In Langflow → **Settings → API Keys**, generate a new key
- Update `LANGFLOW_API_KEY` in `.env`
- Or set `LANGFLOW_API_KEY=` (empty) to disable API key auth

---

### 4. Word document uploads but produces no test cases

**Cause:** The `.docx` file is empty or has non-extractable content (images only, tables with no text).

**Fix:**
- Open the file and confirm it has readable text
- Try copy-pasting the content into a `.json` file's `input_value` field instead
- Check the browser console for a mammoth extraction error

---

### 5. Test cases show no category / all appear uncategorized

**Cause:** The LLM response format changed slightly — the `**Category:**` field is missing or formatted differently.

**Fix:**
- Click **"Raw Markdown"** toggle to inspect the raw LLM output
- If the format differs, update the regex in `App.jsx:parseTestCases()` to match the new field name
- Consider adding a fallback category in the parser (currently returns empty string for missing fields)

---

## Related Modules

This tool is part of the **TestResult_Analyzer** suite. Other modules in the same folder:

| Module                       | Purpose                                             |
|------------------------------|-----------------------------------------------------|
| `AI_TestPlan_Generator`      | Generate formal test plans from Jira tickets        |
| `AI_API_Endpoint_Validator`  | Validate API endpoints from plain English specs     |
| `TestResult_Analysis_AI_Agent` | Analyse Playwright test result JSON failures      |
| `Flaky_Result_Analysis`      | Compare two test runs to identify flaky tests       |

---

## Credits

Built as part of the **AI Tester Blueprint 3.x** curriculum by Pramod Dutta (Principal SDET).
