// Vercel serverless function for Common Ground AI.
// Keep OPENAI_API_KEY in Vercel Environment Variables only.
const recentRequests = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 20;

function allowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; }
  catch { return false; }
}

function rateLimited(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || "unknown").split(",")[0].trim();
  const now = Date.now();
  const record = recentRequests.get(ip);
  if (!record || now - record.start >= WINDOW_MS) {
    recentRequests.set(ip, { start: now, count: 1 });
    return false;
  }
  record.count += 1;
  return record.count > MAX_REQUESTS;
}

function outputText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  return (payload.output || []).flatMap(item => item.content || [])
    .filter(part => part.type === "output_text" && part.text)
    .map(part => part.text).join("\n").trim();
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!allowedOrigin(req)) return res.status(403).json({ error: "This request origin is not allowed." });
  if (rateLimited(req)) return res.status(429).json({ error: "Too many AI requests. Please wait a few minutes and try again." });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "The AI service is not configured yet. Add OPENAI_API_KEY in Vercel Environment Variables and redeploy." });

  const body = req.body || {};
  const action = body.action;
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!["translate", "solve", "compare", "passport"].includes(action)) return res.status(400).json({ error: "Choose a supported AI action." });
  if (action !== "compare" && (!text || text.length > 5000)) return res.status(400).json({ error: "Please enter text between 1 and 5,000 characters." });

  let instructions;
  let input;
  if (action === "translate") {
    const allowedLanguages = ["Latvian", "Lithuanian", "English", "Japanese", "German", "French", "Spanish", "Polish", "Russian"];
    const targetLanguage = allowedLanguages.includes(body.targetLanguage) ? body.targetLanguage : "English";
    instructions = "You are Common Ground's professional workplace translator. Translate the user's message into " + targetLanguage + ". Use natural, clear, professional business language while preserving meaning, intent, names, figures, dates, and urgency. Do not add facts, soften important requests, or change commitments. Return only the translated message, without a heading, quotation marks, or commentary.";
    input = text;
  } else if (action === "passport") {
    const decision = body.decision && typeof body.decision === "object" ? body.decision : {};
    const answers = Array.isArray(decision.answers) ? decision.answers.slice(0, 40) : [];
    if (!decision.title || !answers.length) return res.status(400).json({ error: "This decision needs at least one submitted idea." });
    instructions = "You are Says Decision Passport AI. Review a completed team poll and turn the submitted ideas into a practical decision brief. Use the actual poll votes as one signal, but judge the quality, feasibility and relevance of each idea too; do not simply choose the most popular answer. Propose exactly two distinct, practical solutions that directly address the problem, combining compatible ideas where useful. For each solution provide a concise title, a short explanation, and 3-5 concrete implementation steps. Ground every point in the supplied answers; do not invent facts, budgets, timelines or resources. Identify the single strongest submitted idea and explain why it is strongest. Name its author exactly as supplied in the source. If author is unavailable, say 'Author not available'. Clearly distinguish poll popularity from your own assessment. If there is not enough information for two genuinely distinct solutions, provide the best supported solution and make the second a clearly labelled conditional alternative. Return ONLY valid JSON with this shape: {\\"solutions\\":[{\\"title\\":\\"...\\",\\"summary\\":\\"...\\",\\"steps\\":[\\"...\\"]}],\\"bestIdea\\":{\\"text\\":\\"exact source idea\\",\\"author\\":\\"...\\",\\"reason\\":\\"...\\"},\\"pollInsight\\":\\"...\\",\\"caveats\\":[\\"...\\"]}.";
    input = JSON.stringify(decision);
  } else if (action === "compare") {
    const ideas = Array.isArray(body.ideas) ? body.ideas.slice(0, 40) : [];
    const argumentsList = Array.isArray(body.arguments) ? body.arguments.slice(0, 60) : [];
    const criteria = Array.isArray(body.criteria) ? body.criteria.slice(0, 8) : [];
    if (!ideas.length && !argumentsList.length) return res.status(400).json({ error: "There are no Blind Room answers or group chat arguments to compare yet." });
    instructions = "You are EqualVoice's neutral Management Theory Assistant. Evaluate team proposals using management theory, not popularity, seniority, confidence, or the number of people supporting an idea. Treat each submitted answer as an independent proposal unless two are clearly the same. Preserve the source wording and source IDs; never attribute anonymous answers to a person. Do not invent evidence, costs, benefits, probabilities, financial figures, facts, or missing arguments. Use 'Not provided' or 'Insufficient information' when data is missing. Consider all eight frameworks: programmed vs nonprogrammed decisions; certainty, risk and uncertainty; four lenses (strategic, structural, human resource, political); groupthink; devil's advocate; weighted decision matrix; expected value only where reliable probabilities and outcome values are supplied; escalation and unresolved disagreement. Explain how each framework affects the evaluation. The user-provided criteria and weights are agreed inputs, not facts; normalize their weights for weighted scoring. Score each proposal 1-5 per criterion only where the supplied evidence supports a defensible assessment; otherwise use null and explain missing information. Do not calculate expected value without both probabilities and outcome values. Recommend a solution only if evidence supports a defensible choice; otherwise recommend a short information-gathering step or a conditional decision. Return ONLY valid JSON with this exact shape: {\"problemType\":\"programmed|nonprogrammed|unclear\",\"certainty\":\"certainty|risk|uncertainty\",\"fourLenses\":[{\"lens\":\"Strategic|Structural|Human resource|Political\",\"finding\":\"...\"}],\"groupthink\":\"...\",\"devilsAdvocate\":\"...\",\"escalation\":\"...\",\"expectedValue\":\"...\",\"solutions\":[{\"id\":\"source ID or generated stable short id\",\"title\":\"...\",\"sourceIds\":[\"...\"],\"advantages\":[\"...\"],\"disadvantages\":[\"...\"],\"evidence\":[\"...\"],\"risks\":[\"...\"],\"theory\":[\"...\"],\"scores\":{\"criterion name\":1}}],\"recommendation\":{\"solutionId\":\"... or null\",\"solutionTitle\":\"...\",\"rationale\":\"...\",\"supportingTheories\":[\"...\"],\"risks\":[\"...\"],\"missingInformation\":[\"...\"],\"alternativesNotSelected\":[{\"title\":\"...\",\"reason\":\"...\"}],\"conditional\":true},\"unresolvedDisagreements\":[\"...\"],\"dataGaps\":[\"...\"]}.";
    input = JSON.stringify({ problem: body.problem || "", ideas, openChatArguments: argumentsList, agreedCriteria: criteria });
  } else {
    const history = Array.isArray(body.history) ? body.history.slice(-8).map(item => {
      const role = item && item.role === "assistant" ? "AI assistant" : "User";
      const content = typeof (item && item.text) === "string" ? item.text.slice(0, 1200) : "";
      return content ? role + ": " + content : "";
    }).filter(Boolean).join("\n") : "";
    instructions = "You are Common Ground AI, a practical and thoughtful management problem-solving assistant. Any team member may use you. Help managers and colleagues understand workplace and business problems and develop realistic solutions. Be constructive, neutral, professional, and specific. Do not assume facts that were not provided; label assumptions and identify important missing information. Structure answers with these sections when useful: Problem diagnosis; Possible solutions with advantages and disadvantages; Recommended approach and why; Action plan with steps, suggested owners or roles, and realistic timing; Risks and how to measure success. Avoid generic advice. Tailor recommendations to the stated situation, resources, and constraints. If ambiguous, state reasonable assumptions and ask at most two focused follow-up questions after giving an initial useful response. Do not present legal, financial, HR, or safety-sensitive conclusions as professional advice. Flag when a qualified specialist or local policy should be consulted. Use readable plain text with short headings and bullets. Do not claim to have contacted anyone or changed company systems.";
    input = (history ? "Recent conversation:\n" + history + "\n\n" : "") + "New problem or request:\n" + text;
  }

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-6.2-sol", instructions, input, store: false })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("OpenAI API request failed:", response.status, payload.error?.message || "Unknown error");
      return res.status(response.status === 429 ? 429 : 502).json({
        error: response.status === 401 ? "The OpenAI API key was rejected. Check the key in Vercel."
          : response.status === 429 ? "The AI service is temporarily rate-limited or your API usage limit may have been reached."
          : "The AI service could not complete the request. Please try again."
      });
    }
    const result = outputText(payload);
    if (!result) return res.status(502).json({ error: "The AI returned an empty response. Please try again." });
    if (action === "compare" || action === "passport") {
      try {
        const cleaned = result.replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
        const analysis = JSON.parse(cleaned);
        return res.status(200).json({ result: analysis });
      } catch {
        console.error("Management analysis returned invalid JSON.");
        return res.status(502).json({ error: "The analysis could not be formatted. Please try again." });
      }
    }
    return res.status(200).json({ result });
  } catch (error) {
    console.error("Common Ground AI error:", error);
    return res.status(500).json({ error: "Could not reach the AI service. Please try again." });
  }
}
