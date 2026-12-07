// v2.0 コンセンサス収集（dynamic-router から抽出: Phase 3 残課題）。
// 早期終了最適化・応答パースのロジックは抽出前と同一。
// 実際のエージェント呼び出しは ConsensusAsker コールバックで注入される
// （ルーター上の askForConsensus をテストがスタブできるようにするため）。
import { createLogger } from '../../utils/logger.js';
import type { ConsensusIndicator } from '../../types/consensus.js';
import type { DialogueAgent } from '../../dialogue/contracts.js';
import type { Language, Message } from '../../types/index.js';
import { getRoundGuidanceText, v2PromptTemplates } from '../../templates/v2-prompts.js';

export type ConsensusAsker = (
  agent: DialogueAgent,
  messages: Message[],
  language: Language,
  currentRound: number
) => Promise<ConsensusIndicator>;

const log = createLogger('DynamicRouter');

export class ConsensusCollector {
  private activeChecks = new Set<string>(); // 重複実行防止

  /**
   * 全エージェントからコンセンサスを収集する。
   * 継続票が過半数に達した時点で早期終了し、残りは実測平均からの推定値で埋める。
   */
  async gather(
    agents: DialogueAgent[],
    messages: Message[],
    language: Language,
    currentRound: number,
    ask: ConsensusAsker,
    onLlmCall?: () => void
  ): Promise<ConsensusIndicator[]> {
    const consensusData: ConsensusIndicator[] = [];

    // エージェントの順番をランダムにシャッフル
    const shuffledAgents = [...agents].sort(() => Math.random() - 0.5);
    const totalAgents = shuffledAgents.length;
    const majorityThreshold = Math.floor(totalAgents / 2) + 1; // 真の過半数

    log.info(`Starting optimized consensus gathering - checking up to ${totalAgents} agents, early exit at ${majorityThreshold} continuing votes`);

    let continuingVotes = 0;
    let checkedAgents = 0;

    for (const agent of shuffledAgents) {
      const agentKey = `${agent.getAgent().id}-consensus`;

      // 重複実行チェック
      if (this.activeChecks.has(agentKey)) {
        log.warn(`Skipping duplicate consensus check for ${agent.getAgent().name}`);
        continue;
      }

      this.activeChecks.add(agentKey);

      try {
        const consensus = await ask(agent, messages, language, currentRound);
        onLlmCall?.();
        consensusData.push(consensus);
        checkedAgents++;

        // 継続したい有効票のみをカウント（無効票・フォールバック票は早期終了の継続票に含めない）
        const isValidVote = !consensus.isFallback && consensus.parseStatus !== 'error';
        if (isValidVote && (!consensus.readyToMove || consensus.hasAdditionalPoints)) {
          continuingVotes++;
          log.info(`${agent.getAgent().name} wants to continue (ready:${consensus.readyToMove}, critical:${consensus.hasAdditionalPoints}) (${continuingVotes}/${checkedAgents})`);
        } else if (isValidVote) {
          log.info(`${agent.getAgent().name} ready to conclude (ready:${consensus.readyToMove}, critical:${consensus.hasAdditionalPoints}) (${continuingVotes}/${checkedAgents})`);
        } else {
          log.warn(`${agent.getAgent().name} returned invalid/fallback consensus vote (status:${consensus.parseStatus}); not counting toward early exit`);
        }

        // 早期終了条件: 継続票が過半数を超えた時点で次ラウンドへ
        if (continuingVotes >= majorityThreshold) {
          log.info(`Early exit: ${continuingVotes}/${checkedAgents} agents want to continue (majority reached)`);

          // 既に回答した有効なエージェントの平均満足度を計算（エラー・フォールバックを除外）
          const actualResponses = consensusData.filter(
            c => !c.isFallback && c.parseStatus !== 'error' && !c.reasoning?.includes('Error occurred')
          );
          const avgSatisfaction = actualResponses.length > 0
            ? actualResponses.reduce((sum, c) => sum + c.satisfactionLevel, 0) / actualResponses.length
            : 6; // フォールバック値

          const avgHasAdditionalPoints = actualResponses.length > 0
            ? actualResponses.filter(c => c.hasAdditionalPoints).length / actualResponses.length
            : 0.5;

          log.info(`Early exit estimation: avgSatisfaction=${avgSatisfaction.toFixed(1)}, avgHasAdditionalPoints=${(avgHasAdditionalPoints * 100).toFixed(0)}%`);

          // 残りのエージェントには推定値を追加（既存の平均値に基づく）
          for (let i = checkedAgents; i < totalAgents; i++) {
            const remainingAgent = shuffledAgents[i];
            consensusData.push({
              agentId: remainingAgent.getAgent().id,
              satisfactionLevel: Math.round(avgSatisfaction * 10) / 10, // 既存の平均値を使用
              hasAdditionalPoints: avgHasAdditionalPoints > 0.5, // 過半数が追加ポイントありなら true
              questionsForOthers: [],
              readyToMove: false, // 継続を仮定（過半数が継続票のため）
              reasoning: `Early exit - estimated based on ${actualResponses.length} actual responses (avg satisfaction: ${avgSatisfaction.toFixed(1)})`,
              parseStatus: 'estimated',
              isFallback: true
            });
          }
          break;
        }

      } catch (error) {
        log.error(`Error gathering consensus from ${agent.getAgent().name}:`, error);
        // エラー時は収束方向へ倒さず（readyToMove: false）、明示的に error/isFallback を付与
        consensusData.push({
          agentId: agent.getAgent().id,
          satisfactionLevel: 5,
          hasAdditionalPoints: false,
          questionsForOthers: [],
          readyToMove: false,
          reasoning: 'Error occurred during consensus gathering',
          parseStatus: 'error',
          isFallback: true
        });
        checkedAgents++;
      } finally {
        this.activeChecks.delete(agentKey);
      }
    }

    log.info(`Consensus gathering completed: checked ${checkedAgents}/${totalAgents} agents, ${continuingVotes} want to continue`);
    return consensusData;
  }

  /** コンセンサス確認プロンプトを構築する */
  buildConsensusPrompt(originalQuery: string, messages: Message[], language: Language, currentRound: number): string {
    const recentMessages = messages.slice(-5);
    const contextText = recentMessages.map(m => `${m.agentId}: ${m.content}`).join('\n\n');

    // Detect if topic is philosophical based on query content
    const philosophicalKeywords = ['時間', 'time', '存在', 'existence', '意識', 'consciousness', '本質', 'essence', '哲学', 'philosophy', '真理', 'truth', '永遠', 'eternity'];
    const isPhilosophical = philosophicalKeywords.some(keyword =>
      originalQuery.toLowerCase().includes(keyword.toLowerCase())
    );

    const roundGuidance = getRoundGuidanceText(currentRound, isPhilosophical);
    const additionalGuidance = currentRound <= 2 ?
      'NOTE: In early rounds, consider whether the discussion could benefit from more exploration and different perspectives before concluding.' :
      'Consider: A satisfaction level of 6+ with meaningful insights often indicates readiness for conclusion.';

    const promptTemplate = v2PromptTemplates.dynamic_consensus[language];
    return promptTemplate
      .replace('{originalQuery}', originalQuery)
      .replace('{currentRound}', currentRound.toString())
      .replace('{roundGuidance}', roundGuidance)
      .replace('{contextText}', contextText)
      .replace('{additionalGuidance}', additionalGuidance);
  }

  /** コンセンサス応答（JSON・途中切れ JSON・テキスト形式）を ConsensusIndicator に解析する */
  parseConsensusResponse(response: string, agentId: string): ConsensusIndicator {
    // デフォルト値
    let satisfactionLevel = 5;
    let hasAdditionalPoints = false;
    let questionsForOthers: string[] = [];
    let readyToMove = false; // デフォルトをfalseに変更（慎重な判断）
    let reasoning = '';

    try {
      // 1. Try complete JSON parsing first
      const jsonMatch = response.match(/\[\s*\{[\s\S]*\}\s*\]|\{\s*"[\s\S]*"\s*:\s*[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          const json = Array.isArray(parsed) ? parsed[0] : parsed;
          if (json && typeof json === 'object' && !Array.isArray(json)) {
            const parseStrictBoolean = (val: unknown): boolean | null =>
              typeof val === 'boolean' ? val : null;

            const parseStrictSatisfaction = (val: unknown): number | null => {
              let num: number;
              if (typeof val === 'number') {
                num = val;
              } else if (typeof val === 'string') {
                const trimmed = val.trim();
                if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
                num = Number(trimmed);
              } else {
                return null;
              }
              if (!Number.isFinite(num) || num < 1 || num > 10) return null;
              return Math.round(num);
            };

            const resolveBooleanAliases = (values: unknown[]): { value?: boolean; invalid: boolean } => {
              const defined = values.filter(v => v !== undefined);
              if (defined.length === 0) return { invalid: false };
              const parsedValues = defined.map(parseStrictBoolean);
              if (parsedValues.some(v => v === null)) return { invalid: true };
              const first = parsedValues[0] as boolean;
              if (parsedValues.some(v => v !== first)) return { invalid: true };
              return { value: first, invalid: false };
            };

            let hasInvalidField = false;
            let hasValidVoteSignal = false;

            if (json.satisfaction !== undefined) {
              const parsedSatisfaction = parseStrictSatisfaction(json.satisfaction);
              if (parsedSatisfaction === null) {
                hasInvalidField = true;
              } else {
                satisfactionLevel = parsedSatisfaction;
                hasValidVoteSignal = true;
              }
            }

            const readyResult = resolveBooleanAliases([json.readyToConclude, json.readyToMove]);
            if (readyResult.invalid) {
              hasInvalidField = true;
            } else if (readyResult.value !== undefined) {
              readyToMove = readyResult.value;
              hasValidVoteSignal = true;
            }

            const additionalResult = resolveBooleanAliases([
              json.additionalPoints,
              json.anotherRoundValuable,
              json.hasAdditionalPoints
            ]);
            if (additionalResult.invalid) {
              hasInvalidField = true;
            } else if (additionalResult.value !== undefined) {
              hasAdditionalPoints = additionalResult.value;
            }

            if (json.questions && Array.isArray(json.questions)) {
              questionsForOthers = json.questions.map((q: unknown) => String(q));
            }

            if (json.reasoning) reasoning = String(json.reasoning);

            if (hasInvalidField || !hasValidVoteSignal) {
              log.warn(
                `Invalid consensus JSON payload for ${agentId} (hasInvalidField=${hasInvalidField}, hasValidVoteSignal=${hasValidVoteSignal}), marking as fallback`
              );
              return {
                agentId,
                satisfactionLevel: 5,
                hasAdditionalPoints: false,
                questionsForOthers: [],
                readyToMove: false,
                reasoning: reasoning || 'Invalid consensus JSON fields; treated as fallback',
                parseStatus: 'fallback',
                isFallback: true
              };
            }

            return {
              agentId,
              satisfactionLevel,
              hasAdditionalPoints,
              questionsForOthers,
              readyToMove,
              reasoning,
              parseStatus: 'parsed',
              isFallback: false
            };
          }
        } catch (e) {
          log.warn(`JSON parsing failed for ${agentId}, attempting truncated JSON recovery`, e);
        }
      }

      // 1.5. Truncated JSON recovery (e.g. max_tokens cut-off mid-JSON)
      const recovered = this.recoverTruncatedJson(response, agentId);
      if (recovered) {
        log.warn(`Recovered consensus response from truncated JSON for ${agentId} (satisfaction=${recovered.satisfactionLevel}, ready=${recovered.readyToMove})`);
        return recovered;
      }

      // 2. Fallback to Text Parsing
      const lines = response.split('\n');
      let capturingReasoning = false;
      const reasoningLines: string[] = [];
      let matchedStructuredField = false;
      let textHasInvalidField = false;

      const parseTextYesNo = (rawValue: string): boolean | null => {
        const cleaned = rawValue.trim().toLowerCase();
        if (/^(yes|true)\b/.test(cleaned)) return true;
        if (/^(no|false)\b/.test(cleaned)) return false;
        return null;
      };

      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();

        if (trimmed.startsWith('Satisfaction:')) {
          const rawSat = trimmed.slice('Satisfaction:'.length).trim();
          const match = rawSat.match(/^(-?\d+(?:\.\d+)?)(?:\s*\/\s*10)?(?:\s|$)/);
          if (match) {
            const num = Number(match[1]);
            if (Number.isFinite(num) && num >= 1 && num <= 10) {
              satisfactionLevel = Math.round(num);
              matchedStructuredField = true;
            } else {
              textHasInvalidField = true;
            }
          } else {
            textHasInvalidField = true;
          }
          capturingReasoning = false;
        } else if (trimmed.startsWith('Meaningful insights:')) {
          // 新しいフォーマットでは meaningful insights を評価
          // 意味ある洞察は満足度の指標であり、追加議論の必要性とは別
          // hasAdditionalPointsは別途Critical pointsで判定する
          capturingReasoning = false;
        } else if (trimmed.startsWith('Ready to conclude:')) {
          const parsedReady = parseTextYesNo(trimmed.slice('Ready to conclude:'.length));
          if (parsedReady === null) {
            textHasInvalidField = true;
          } else {
            readyToMove = parsedReady;
            matchedStructuredField = true;
          }
          capturingReasoning = false;
        } else if (trimmed.startsWith('Critical points remaining:')) {
          const parsedCritical = parseTextYesNo(trimmed.slice('Critical points remaining:'.length));
          if (parsedCritical === null) {
            textHasInvalidField = true;
          } else {
            if (parsedCritical) {
              readyToMove = false; // 重要ポイントがあれば継続
              hasAdditionalPoints = true;
            }
            matchedStructuredField = true;
          }
          capturingReasoning = false;
        } else if (trimmed.startsWith('Reasoning:')) {
          // Reasoning の開始
          const firstLine = trimmed.replace('Reasoning:', '').trim();
          if (firstLine) {
            reasoningLines.push(firstLine);
          }
          capturingReasoning = true;
        } else if (capturingReasoning && trimmed) {
          // Reasoning の続き（空行でない場合）
          // 次のフィールドの開始をチェック
          const isNextField = trimmed.match(/^(Satisfaction|Meaningful insights|Ready to conclude|Critical points remaining|New insights|Another round):/i);
          if (isNextField) {
            capturingReasoning = false;
            // このラインは次のイテレーションで処理される
            i--; // ループカウンタを戻す
          } else {
            reasoningLines.push(trimmed);
          }
        }
      }

      // Reasoning を結合
      const textReasoning = reasoningLines.join(' ').trim();
      if (textReasoning) {
        reasoning = textReasoning;
      }

      if (matchedStructuredField && !textHasInvalidField) {
        // 満足度ベースの自動判定ロジック強化
        if (satisfactionLevel >= 7 && hasAdditionalPoints && !readyToMove) {
          log.info(`${agentId}: High satisfaction (${satisfactionLevel}) detected, considering readiness adjustment`);
        }

        return {
          agentId,
          satisfactionLevel,
          hasAdditionalPoints,
          questionsForOthers,
          readyToMove,
          reasoning,
          parseStatus: 'parsed',
          isFallback: false
        };
      }

      log.warn(`Failed to parse consensus response from ${agentId}; falling back to default values (satisfaction=5, ready=false)`);
    } catch (error) {
      log.warn(`Error parsing consensus response from ${agentId}:`, error);
    }

    return {
      agentId,
      satisfactionLevel: 5,
      hasAdditionalPoints: false,
      questionsForOthers: [],
      readyToMove: false,
      reasoning,
      parseStatus: 'fallback',
      isFallback: true
    };
  }

  /**
   * 途中で切れた JSON（max_tokens 打ち切り等）からトップレベルのみを構造走査して主要フィールドを救出する。
   * ネスト内キー・重複キー・値欠落・不正型・範囲外（1-10）・alias 矛盾を検出した場合は null を返し fallback へ落とす。
   */
  private recoverTruncatedJson(response: string, agentId: string): ConsensusIndicator | null {
    const startIdx = response.indexOf('{');
    if (startIdx === -1) {
      return null;
    }

    const topLevelFields = new Map<string, string>();
    const len = response.length;
    let i = startIdx + 1;

    const skipWs = () => {
      while (i < len && /\s/.test(response[i])) i++;
    };

    const readJsonString = (): { value: string; closed: boolean } | null => {
      if (response[i] !== '"') return null;
      i++; // opening quote
      let out = '';
      while (i < len) {
        const ch = response[i];
        if (ch === '\\') {
          if (i + 1 >= len) return { value: out, closed: false };
          const next = response[i + 1];
          if (next === 'n') out += '\n';
          else if (next === 't') out += '\t';
          else if (next === 'r') out += '\r';
          else out += next;
          i += 2;
          continue;
        }
        if (ch === '"') {
          i++; // closing quote
          return { value: out, closed: true };
        }
        out += ch;
        i++;
      }
      return { value: out, closed: false };
    };

    while (i < len) {
      skipWs();
      if (i >= len || response[i] === '}') break;

      // Expect top-level string key
      if (response[i] !== '"') return null;
      const keyRes = readJsonString();
      if (!keyRes || !keyRes.closed) break; // truncated mid-key at EOF
      const key = keyRes.value;

      if (topLevelFields.has(key)) {
        // Duplicate key at top level -> reject
        return null;
      }

      skipWs();
      if (i >= len) break; // truncated before ':'
      if (response[i] !== ':') return null;
      i++; // ':'
      skipWs();
      if (i >= len) {
        // Truncated immediately after ':' without value
        break;
      }

      const ch = response[i];
      if (ch === ',' || ch === '}') {
        // Explicit missing value like `"additionalPoints":,` -> invalid
        return null;
      }

      if (ch === '"') {
        const strVal = readJsonString();
        if (!strVal) return null;
        topLevelFields.set(key, JSON.stringify(strVal.value));
        if (!strVal.closed) break;
      } else if (ch === '{' || ch === '[') {
        // Skip nested object/array while preserving raw slice for questions array
        const valStart = i;
        let depth = 0;
        let inStr = false;
        while (i < len) {
          const c = response[i];
          if (inStr) {
            if (c === '\\') {
              i += 2;
              continue;
            }
            if (c === '"') inStr = false;
          } else {
            if (c === '"') inStr = true;
            else if (c === '{' || c === '[') depth++;
            else if (c === '}' || c === ']') {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
          }
          i++;
        }
        topLevelFields.set(key, response.slice(valStart, i).trim());
        if (depth > 0) break; // truncated inside nested container
      } else {
        // Primitive token (number, boolean, null)
        const valStart = i;
        while (i < len && response[i] !== ',' && response[i] !== '}' && !/\s/.test(response[i])) {
          i++;
        }
        const rawToken = response.slice(valStart, i).trim();
        if (!rawToken) return null;
        topLevelFields.set(key, rawToken);
      }

      skipWs();
      if (i < len && response[i] === ',') {
        i++;
      } else if (i < len && response[i] === '}') {
        break;
      }
    }

    const parseStrictBoolToken = (raw: string | undefined): { present: boolean; value?: boolean; invalid: boolean } => {
      if (raw === undefined) return { present: false, invalid: false };
      if (raw === 'true') return { present: true, value: true, invalid: false };
      if (raw === 'false') return { present: true, value: false, invalid: false };
      return { present: true, invalid: true };
    };

    const rawSat = topLevelFields.get('satisfaction');
    let satisfactionLevel = 5;
    let hasValidSat = false;
    if (rawSat !== undefined) {
      if (!/^\d+(?:\.\d+)?$/.test(rawSat)) return null;
      const num = Number(rawSat);
      if (!Number.isFinite(num) || num < 1 || num > 10) return null;
      satisfactionLevel = Math.round(num);
      hasValidSat = true;
    }

    const readyA = parseStrictBoolToken(topLevelFields.get('readyToConclude'));
    const readyB = parseStrictBoolToken(topLevelFields.get('readyToMove'));
    if (readyA.invalid || readyB.invalid) return null;
    if (readyA.present && readyB.present && readyA.value !== readyB.value) return null;
    const hasValidReady = readyA.present || readyB.present;
    const readyToMove = readyA.present ? (readyA.value as boolean) : readyB.present ? (readyB.value as boolean) : false;

    const addTokens = [
      parseStrictBoolToken(topLevelFields.get('additionalPoints')),
      parseStrictBoolToken(topLevelFields.get('anotherRoundValuable')),
      parseStrictBoolToken(topLevelFields.get('hasAdditionalPoints'))
    ];
    if (addTokens.some(t => t.invalid)) return null;
    const presentAdd = addTokens.filter(t => t.present).map(t => t.value as boolean);
    if (presentAdd.length > 1 && presentAdd.some(v => v !== presentAdd[0])) return null;
    const hasAdditionalPoints = presentAdd.length > 0 ? presentAdd[0] : false;

    if (!hasValidSat && !hasValidReady) {
      return null;
    }

    let reasoning = '';
    const rawReasoning = topLevelFields.get('reasoning');
    if (rawReasoning && rawReasoning.startsWith('"')) {
      try {
        reasoning = String(JSON.parse(rawReasoning)).trim();
      } catch {
        reasoning = rawReasoning.replace(/^"|"$/g, '').trim();
      }
    }

    const questionsForOthers: string[] = [];
    const rawQuestions = topLevelFields.get('questions');
    if (rawQuestions && rawQuestions.startsWith('[')) {
      const itemRegex = /"((?:[^"\\]|\\.)+)"/g;
      let m: RegExpExecArray | null;
      while ((m = itemRegex.exec(rawQuestions)) !== null) {
        questionsForOthers.push(m[1].replace(/\\"/g, '"').trim());
      }
    }

    return {
      agentId,
      satisfactionLevel,
      hasAdditionalPoints,
      questionsForOthers,
      readyToMove,
      reasoning,
      parseStatus: 'recovered',
      isFallback: false
    };
  }
}
