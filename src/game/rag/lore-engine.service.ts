/* eslint-disable */
import { signal, computed, inject, effect } from '../ng';
import { GameStateService } from "../game-state.service";
import { SYSTEM_RULES } from "../system-rules";
import { TimelineDAGState, TimelineNode, WhatIfScenarioData } from "./timeline-dag";
import { MergeResult } from "./world-merge-resolver";

export interface ScoredChoice {
  id: string;
  text: string;
  weight: number;
  isValid: boolean;
  failureReasons: string[];
}

export interface RetrievedLore {
  entry: { key: string; content: string };
  relevanceScore: number;
  reason: string;
}

export interface OrchestratorDecision {
  strategy: number;
  action: 'return' | 'requery' | 'escalate_llm' | 'kernel_answer';
  confidence: number;
  reasoning: string;
  anomalyCount: number;
  decisionId?: number; // P1 FIX
  npcId?: string;
  npcArchetype?: string;
  degraded?: boolean;
}

