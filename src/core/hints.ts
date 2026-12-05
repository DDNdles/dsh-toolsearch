/**
 * Built-in search hints for DeepSeek Harness first-party and common ecosystem tools.
 * Mirrors ZCode's `metadata.searchHint` table so keyword queries like "cron",
 * "background log", "terminal pty", "word pdf", or "workflow" rank accurately
 * without rewriting any tool's provider description.
 */
export const BUILTIN_TOOL_SEARCH_HINTS: Readonly<Record<string, string>> = Object.freeze({
  // Core filesystem / shell / web (useful when deferPolicy is "defer-all")
  read: 'read file contents lines from workspace disk',
  write: 'create or overwrite a file on disk',
  edit: 'modify replace text in an existing file',
  apply_patch: 'apply unified diff patch across multiple files',
  str_replace_editor: 'edit file with string replacement commands',
  read_image: 'inspect view an image screenshot png jpg',
  glob: 'find locate files by glob path pattern',
  grep: 'search text regex pattern inside file contents ripgrep',
  bash: 'run execute shell bash terminal command script',
  pwsh: 'run execute PowerShell windows shell command script',
  web_search: 'search the web internet for current information',
  web_fetch: 'fetch download and extract content from a URL webpage',
  todo_write: 'manage update the session task checklist todo list',
  ask_user_question: 'ask the user a clarifying multiple choice question',
  skill: 'load activate an installed skill instruction guide',

  // Scheduling & automation
  schedule_create: 'schedule create a recurring cron or one-shot timer job',
  schedule_list: 'list active scheduled cron jobs and timers',
  schedule_view: 'inspect view details of a scheduled cron job',
  schedule_edit: 'update pause cancel delete a scheduled cron job',

  // Background jobs
  job_output: 'read output logs from a background job or process',
  job_list: 'list running and finished background jobs',
  job_kill: 'stop terminate kill a running background job',

  // Interactive PTY terminals
  terminal_open: 'open start an interactive PTY terminal session',
  terminal_send: 'send input keystrokes command text to a PTY terminal',
  terminal_read: 'read screen output buffer from an interactive PTY terminal',
  terminal_signal: 'send signal SIGINT Ctrl-C kill to a PTY terminal',
  terminal_close: 'close terminate an interactive PTY terminal session',
  terminal_list: 'list active interactive PTY terminal sessions',

  // Session query & history search
  session_search: 'search past conversation sessions transcripts history',
  session_event_search: 'search events inside conversation session logs',
  session_trace: 'inspect execution trace timeline of a session',
  session_event_trace: 'trace causal chain of session events',
  session_event_read: 'read specific event payload from session log',

  // Goals & autonomous loops
  get_goal: 'read current long-running goal status and criteria',
  create_goal: 'create set a persistent autonomous goal objective',
  update_goal: 'update progress complete or cancel a goal',
  ralph: 'run iterative autonomous refinement loop until verified',
  'ralph-loop': 'run iterative autonomous refinement loop until verified',

  // Multi-agent teams & subagent control
  list_subagent_models: 'list available models for delegating subagents',
  list_agents: 'list active subagents and background agent tasks',
  wait_agent: 'wait for a running subagent to finish and return result',
  send_message: 'send a message to a running subagent or teammate',
  interrupt_agent: 'cancel stop interrupt a running subagent',
  team_task_create: 'create a shared task on the agent team board',
  team_task_list: 'list tasks on the agent team board',
  team_task_get: 'read details of an agent team task',
  team_task_update: 'update status owner or notes of an agent team task',

  // Office documents & deliverables
  office_render: 'render Word PowerPoint Excel PDF document pages to images',
  office_convert: 'convert Office docx xlsx pptx documents to PDF',
  office_recalculate: 'recalculate Excel spreadsheet formulas',
  present: 'present final deliverable files artifacts to the user',

  // Workspace & Cordis inspection
  working_directory: 'inspect or change current working directory cwd',
  load_workspace_dependencies: 'load inspect project workspace dependencies',
  cordis_inspect_list: 'inspect list loaded Cordis services plugins events slots',
  cordis_inspect_query: 'query inspect live Cordis runtime contracts and state',

  // Companion DSH ecosystem plugins (dsh-workflow, dsh-autocompact, etc.)
  CreateWorkflow: 'create compile and launch a typed multi-agent dynamic workflow script',
  AmendWorkflow: 'revise amend a running or stopped dynamic workflow reusing actor cache',
  FillWorkflowHole: 'fill a suspended workflow hole with TypeScript code to resume execution',
  GetWorkflowRun: 'inspect workflow run progress phases subagents artifacts and results',
  ListWorkflowRuns: 'list dynamic workflow runs in the current workspace',
  ResumeWorkflowRun: 'resume replay a stopped dynamic workflow run',
  ResolveWorkflowQuestion: 'answer an escalated question from a workflow subagent',
  EvalWorkflowSnippet: 'evaluate a quick TypeScript workflow verification snippet',
  ListModels: 'list configured LLM providers models reasoning efforts and context windows',
  WorkflowModels: 'save or read custom subagent model routing preferences and notes',
  compact_context: 'compact summarize earlier conversation history on task switch',
});

export function lookupSearchHint(toolName: string, explicitHint?: string): string | undefined {
  if (explicitHint && explicitHint.trim().length > 0) return explicitHint.trim();
  return BUILTIN_TOOL_SEARCH_HINTS[toolName];
}
