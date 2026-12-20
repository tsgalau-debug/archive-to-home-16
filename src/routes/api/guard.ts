import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getDecisionsClient } from "@/server-lib/gemini-client";
import {
  evaluateDecisionGuardResults,
  extractAiErrorStatus,
  guardState,
  parseQuotaCooldownMs,
  type DecisionGuardRawAnswer,
} from "@/server-lib/turn-helpers";

const Body = z.object({
  mcName: z.string().trim().min(1).max(120),
  currentLocation: z.string().trim().min(1).max(200),
  currentDay: z.number().int().min(1).default(1),
  currentWeekday: z.string().max(40).default("Senin"),
  currentTime: z.string().max(20).default("08:00"),
  playerChoice: z.string().trim().min(1).max(4000),
  privateEvents: z
    .array(
      z.object({
        turnIndex: z.number().int().min(0),
        summary: z.string().max(1200),
        location: z.string().max(200),
      }),
    )
    .max(20)
    .default([]),
  temporalHistory: z
    .array(
      z.object({
        turnIndex: z.number().int().min(0),
        day: z.number().int().min(1),
        weekday: z.string().max(40),
        time: z.string().max(20),
        relativeLabel: z.string().max(120),
        summary: z.string().max(800),
      }),
    )
    .max(20)
    .default([]),
  worldNpcs: z
    .array(
      z.object({
        name: z.string().max(120),
        location: z.string().max(200),
        activity: z.string().max(400).optional(),
        isAtScene: z.boolean(),
      }),
    )
    .max(40)
    .default([]),
  draftNarrative: z.string().max(30_000).default(""),
  draftDay: z.number().int().min(0).optional(),
  draftTime: z.string().max(20).optional(),
  draftBlocks: z
    .array(
      z.object({
        name: z.string().max(120),
        narration: z.string().max(4000),
        dialogue: z.string().max(4000),
        action: z.string().max(2000),
      }),
    )
    .max(30)
    .default([]),
  draftNpcState: z
    .array(
      z.object({
        nama: z.string().max(120),
        lokasi: z.string().max(200).optional(),
        aktivitas: z.string().max(400).optional(),
      }),
    )
    .max(30)
    .default([]),
});

export const Route = createFileRoute("/api/guard")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json(
            { error: "Invalid guard payload." },
            { status: 400 },
          );
        }

        const decisionsAi = getDecisionsClient();
        if (!decisionsAi) {
          return Response.json(
            {
              error:
                "GEMINI_API_KEY is not configured for the Decisions Guard.",
              code: "DECISIONS_UNAVAILABLE",
            },
            { status: 503 },
          );
        }

        const now = Date.now();
        if (guardState.cooldownUntil > now) {
          const retryAfterMs = Math.max(1000, guardState.cooldownUntil - now);
          const retryAfterSec = Math.ceil(retryAfterMs / 1000);
          return Response.json(
            {
              error: "Decisions Guard API is cooling down due to rate limits.",
              code: "DECISIONS_COOLDOWN",
              retryAfterMs,
            },
            {
              status: 429,
              headers: { "Retry-After": String(retryAfterSec) },
            },
          );
        }

        const {
          mcName,
          currentLocation,
          currentDay,
          currentWeekday,
          currentTime,
          playerChoice,
          privateEvents,
          temporalHistory,
          worldNpcs,
          draftNarrative,
          draftDay,
          draftTime,
          draftBlocks,
          draftNpcState,
        } = parsed.data;

        const structuredInput = {
          mcName,
          currentLocation,
          currentTimelineState: {
            currentDay,
            currentWeekday,
            currentTime,
          },
          playerChoice,
          privateEventsWithoutSceneNpcWitnesses: privateEvents,
          datedChronicleHistory: temporalHistory,
          canonicalWorldNpcsBeforeTurn: worldNpcs,
          draftTurnOutput: {
            narrative: draftNarrative,
            mc_state_day: draftDay ?? null,
            mc_state_time: draftTime ?? null,
            narrative_blocks: draftBlocks,
            npc_state: draftNpcState,
          },
        };

        try {
          const result = await decisionsAi.decisions.create({
            model: "gemini-decision-2",
            input: [{ type: "text", text: JSON.stringify(structuredInput) }],
            questions: {
              npc_knowledge_leak: {
                type: "noul",
                instructions:
                  "Evaluate whether any non-protagonist NPC in draftTurnOutput demonstrates prior knowledge of an unwitnessed secret in privateEventsWithoutSceneNpcWitnesses. Return false if privateEventsWithoutSceneNpcWitnesses is empty or if no NPC speaks or acts.",
                criteria: {
                  true_description:
                    "An NPC speaks, reacts, or acts as if they already know about a private/unwitnessed MC action or distant event from privateEventsWithoutSceneNpcWitnesses without witnessing it or being informed by the MC in playerChoice or the current scene.",
                  false_description:
                    "privateEventsWithoutSceneNpcWitnesses is empty, no NPC speaks/acts, or NPCs only reference what they directly witnessed, what is publicly observable at currentLocation, or what the MC explicitly revealed in playerChoice/this scene.",
                },
              },
              npc_presence_mismatch: {
                type: "noul",
                instructions:
                  "Evaluate whether physical NPC presence in draftTurnOutput (narrative & narrative_blocks) disagrees with draftTurnOutput.npc_state. Ignore blocks belonging to mcName or the narrator ('Narator'/'Narrator'), and ignore off-scene NPCs who are only mentioned in thought, memory, or dialogue.",
                criteria: {
                  true_description:
                    "A non-MC, non-narrator NPC physically speaks, arrives, or acts at currentLocation in the draft scene yet is omitted from draftTurnOutput.npc_state or tagged at a different location, OR an NPC is listed in npc_state at currentLocation despite explicitly departing or never arriving.",
                  false_description:
                    "draftTurnOutput.npc_state accurately reflects all physically present NPCs at currentLocation (or no NPCs are present in the scene and mere mentions/memories of absent NPCs are excluded from npc_state).",
                },
              },
              temporal_reference_violation: {
                type: "noul",
                instructions:
                  "Evaluate whether draftTurnOutput misstates dates, weekdays, or relative time expressions for past events in datedChronicleHistory relative to currentTimelineState, or regresses mc_state_day below currentDay. Return false if datedChronicleHistory is empty and mc_state_day is not below currentDay.",
                criteria: {
                  true_description:
                    "mc_state_day < currentDay; OR narration/dialogue describes a past-day event (day < currentDay) using present-day words ('hari ini', 'pagi ini', 'siang ini', 'sore ini', 'malam ini'); OR calls an event from >=2 days ago (day <= currentDay - 2) 'kemarin', 'tadi malam', or 'semalam'; OR uses wrong weekday names ('Senin'..'Minggu') contradicting datedChronicleHistory.",
                  false_description:
                    "mc_state_day >= currentDay (or null), and every temporal expression ('hari ini' for day === currentDay, 'kemarin' / 'malam kemarin' / 'tadi malam' for day === currentDay - 1, 'N hari lalu' for older events) and weekday name accurately matches datedChronicleHistory.",
                },
              },
              scene_npc_continuity_severity: {
                type: "score",
                instructions:
                  "Assign the single matching severity level (0=Consistent, 1=Minor spatial metadata sync issue only, 2=Critical continuity violation) for draftTurnOutput against currentTimelineState, privateEventsWithoutSceneNpcWitnesses, datedChronicleHistory, and canonicalWorldNpcsBeforeTurn.",
                criteria: [
                  "Level 0 (Consistent): Zero epistemic knowledge leaks, zero temporal/day or weekday contradictions, and draftTurnOutput.npc_state matches physically present NPCs.",
                  "Level 1 (Minor sync issue only): Narration, dialogue, and time/day references are valid with zero knowledge leaks or temporal errors, but npc_state omits an arriving/speaking NPC or still lists a departing NPC.",
                  "Level 2 (Critical continuity violation): An NPC leaks unwitnessed info from privateEventsWithoutSceneNpcWitnesses, a temporal/day speech violation or mc_state_day < currentDay occurs, or an NPC impossibly teleports across locations without travel narration.",
                ],
              },
              recommended_repair: {
                type: "choice",
                instructions:
                  "Select the single system repair action that strictly matches the epistemic, spatial, and temporal state of draftTurnOutput.",
                criteria: {
                  accept:
                    "No knowledge leak, no temporal/day error, and npc_state matches physical NPC presence in the scene.",
                  reconcile_npc_state:
                    "Narration, dialogue, epistemic boundaries, and temporal references are all valid; only npc_state metadata needs deterministic syncing for arriving/departing NPCs.",
                  regenerate_with_guard:
                    "Draft contains an NPC epistemic leak from privateEventsWithoutSceneNpcWitnesses, a temporal/day violation, or impossible NPC teleportation requiring full turn regeneration.",
                },
              },
            },
          });

          if (!result.answers) {
            return Response.json(
              {
                error:
                  "Decisions Guard did not return answers for the evaluated draft.",
                promptFeedback: result.prompt_feedback ?? null,
              },
              { status: 400 },
            );
          }

          guardState.cooldownUntil = 0;
          const evaluated = evaluateDecisionGuardResults(
            result.answers as unknown as Record<
              string,
              DecisionGuardRawAnswer | undefined
            >,
          );

          return Response.json({
            mode: "decisions-api",
            ...evaluated,
          });
        } catch (err) {
          const status = extractAiErrorStatus(err);
          const message =
            err instanceof Error && err.message.trim().length > 0
              ? err.message
              : "Decisions Guard evaluation failed.";

          if (status === 429 || status === 402) {
            const cooldownMs = parseQuotaCooldownMs(message);
            guardState.cooldownUntil = Date.now() + cooldownMs;
            if (status === 429) {
              return Response.json(
                { error: message, retryAfterMs: cooldownMs },
                {
                  status: 429,
                  headers: {
                    "Retry-After": String(Math.ceil(cooldownMs / 1000)),
                  },
                },
              );
            }
          }

          return Response.json({ error: message }, { status });
        }
      },
    },
  },
});
