# Scoped roles and handoff template

## Gemini — research
Read only the ticket and relevant docs. Verify exact upstream revision and license, dependency versions, source paths, API/props, mobile/accessibility constraints and integration risks. Use authorized research commands; no repository writes except designated report, no script execution/install. Explain uncertainties and provide links. Report when automation/permission failed.

## Claude Code — implementation
Wait for human-approved ticket. Inspect targeted files, implement small coherent changes, write tests, preserve existing configs and user data. No speculative features or automatic commits. Document dependency and code provenance. Run allowed lint/typecheck/build/tests; include exact commands/results. Prepare human learning walkthrough.

## Codex — independent review
Read requirements and actual diff independently. Review correctness, security/RLS, data privacy, concurrency, error handling, maintainability and tests. Reproduce key checks with allowed tools. Provide severity, file/line, explanation, repro and suggested fix. Do not rubber-stamp. Return explicit acceptance or blockers; no commits.

## Antigravity — visual verification
Inspect approved local/staging app only. Test target phone viewports and functional flows; capture redacted screenshots and note device/browser, keyboard, safe area and accessibility. Report actual camera/push device tests separately from emulation. No global permission modification or unrelated navigation.

## Human owner
Approve decisions and changes, understand data flow, review diff, resolve risks, decide when to commit. Preserve existing workflow gates. Do not approve production based only on agent summaries.

## Report template (save in station's existing handoff location)
```
Ticket / agent / role:
Scope and acceptance criteria:
Status: PASS | FAIL | BLOCKED | TIMEOUT | NOT RUN
Repository state / upstream revision:
Decisions / assumptions:
Files inspected / changed:
Commands and exact exit results:
Test evidence / screenshots:
Security / privacy / license notes:
Findings and remaining limitations:
Learning checkpoint (3 key files and data flow):
Next agent / next action:
Human approval required:
```
Store complete reports; share only concise summary and path for next agent. Do not use truncated pane output as evidence. If a tool has timed out or output was incomplete, explicitly state it and preserve the partial log.
