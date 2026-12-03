export type ScenarioId = 'kanban' | 'ledger' | 'event' | 'custom';
export type StepType = 'plan' | 'build' | 'fix';
export type StageStatus = 'waiting' | 'ready' | 'running' | 'done' | 'fallback' | 'failed';
export type IterationMode = 'build' | 'plan';

export interface TurnStepRecord {
  step: StepType | 'qa';
  label: string;
  status: 'ok' | 'fallback' | 'error';
  detail: string;
  provider: string;
  durationMs: number;
  tokens?: number;
}

export interface IterationTurn {
  id: string;
  index: number;
  prompt: string;
  mode: IterationMode;
  baseVersion?: number | null;
  planSummary?: string;
  planSnapshot?: Plan;
  steps?: TurnStepRecord[];
  assistantSummary?: string;
  followUps?: string[];
  snapshotVersions: number[];
  status: 'running' | 'waiting_plan' | 'done' | 'fallback' | 'error';
  notes?: string;
  createdAt: number;
}

export interface Plan {
  title: string;
  summary: string;
  scenario: ScenarioId;
  features: string[];
  dataModel: string[];
  constraints: string[];
  followUps?: string[];
}

export interface Snapshot {
  version: number;
  label: string;
  code: string;
  source: 'build' | 'fix' | 'drill';
  createdAt: number;
}

export interface TraceEntry {
  id: string;
  step: StepType | 'qa';
  label: string;
  startedAt: number;
  durationMs: number;
  status: 'ok' | 'error';
  detail: string;
  provider: string;
  tokens?: number;
  fallback?: boolean;
}

export type AssertionStatus = 'pass' | 'fail' | 'pending';

export interface Assertion {
  id: 'structure' | 'runtime' | 'interactive';
  name: string;
  status: AssertionStatus;
  detail: string;
}

export interface RuntimeError {
  message: string;
  source?: string;
}

export type QaStatus = 'idle' | 'running' | 'pass' | 'fail';

export interface Project {
  id: string;
  name: string;
  requirement: string;
  scenario: ScenarioId;
  plan: Plan | null;
  planConfirmed: boolean;
  snapshots: Snapshot[];
  activeVersion: number | null;
  fixCount: number;
  runtimeErrors: RuntimeError[];
  assertions: Assertion[];
  qaStatus: QaStatus;
  stageFallbacks?: Partial<Record<StepType, string>>;
  turns?: IterationTurn[];
  traces: TraceEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface Workspace {
  projects: Project[];
  activeId: string;
}

export interface HandoffPacket {
  goal: string;
  lockedConstraints: string[];
  upstreamSummary: string;
}

export interface AgentStepRequest {
  stepType: StepType;
  requirement: string;
  context: {
    plan?: Plan | null;
    basePlan?: Plan | null;
    code?: string;
    turnsSummary?: string[];
    errors?: RuntimeError[];
    attempt?: number;
    handoff?: HandoffPacket;
  };
}

export interface AgentStepResult {
  stepType: StepType;
  plan?: Plan;
  code?: string;
  provider: string;
  notes: string;
  tokens?: number;
  fallback?: boolean;
}
