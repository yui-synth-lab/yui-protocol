import React, { useRef, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Session, Message, DialogueStage, Agent } from '../types/index';

interface MessagesViewProps {
  session: Session;
  messages: Message[];
  availableAgents: Agent[];
  currentStage: DialogueStage | null;
  onScroll?: (shouldAutoScroll: boolean) => void;
  shouldAutoScroll: boolean;
  protocolVersion?: '1.0' | '2.0';
  showAgentsOnly?: boolean;
}

const MessagesView: React.FC<MessagesViewProps> = ({
  session,
  messages,
  availableAgents,
  currentStage,
  onScroll,
  shouldAutoScroll,
  protocolVersion = '1.0',
  showAgentsOnly = false
}) => {
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  // Filter messages based on showAgentsOnly prop
  const filteredMessages = showAgentsOnly
    ? messages.filter(m => (m.role === 'agent' && m.agentId !== 'facilitator-001') || m.role === 'user')
    : messages;

  // Auto-scroll to bottom when new messages are added
  useEffect(() => {
    if (shouldAutoScroll && filteredMessages.length > 0) {
      scrollToBottom();
    }
  }, [filteredMessages.length, shouldAutoScroll]);

  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  // Handle scroll events to detect if user has scrolled up
  const handleScroll = () => {
    if (!messagesContainerRef.current || !onScroll) return;

    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    const isAtBottom = scrollTop + clientHeight >= scrollHeight - 5;

    if (!isAtBottom && shouldAutoScroll) {
      onScroll(false);
    } else if (isAtBottom && !shouldAutoScroll) {
      onScroll(true);
    }
  };

  const formatTimestamp = (timestamp: Date) => {
    return new Date(timestamp).toLocaleTimeString();
  };

  const getAgentAvatar = (agentId: string) => {
    if (!availableAgents) return '🤖';
    const agent = availableAgents.find(a => a.id === agentId);
    return agent?.avatar || '🤖';
  };

  const getAgentName = (agentId: string) => {
    if (!availableAgents) return agentId;
    const agent = availableAgents.find(a => a.id === agentId);
    return agent?.name || agentId;
  };


  const getUserAvatar = () => '🧑‍💻';

  const getStageLabel = (stage?: DialogueStage) => {
    if (!stage) return '';

    const stageLabels: Record<string, string> = {
      'individual-thought': '🧠 Individual Thought',
      'mutual-reflection': '🔄 Mutual Reflection',
      'mutual-reflection-summary': '📋 Mutual Reflection Summary',
      'conflict-resolution': '⚖️ Conflict Resolution',
      'conflict-resolution-summary': '📋 Conflict Resolution Summary',
      'synthesis-attempt': '🔗 Synthesis Attempt',
      'synthesis-attempt-summary': '📋 Synthesis Attempt Summary',
      'output-generation': '📤 Output Generation',
      'finalize': '✅ Finalize',
      'facilitator': '🧭 Facilitator',
      'voting': '🗳️ Voting',
      'perspective-shift': '🔄 Perspective Shift',
      'deep-dive': '🔍 Deep Dive',
      'clarification': '❓ Clarification',
      'consensus-check': '📊 Consensus Check'
    };

    return stageLabels[stage] || stage;
  };

  const getStageColor = (stage?: DialogueStage) => {
    if (!stage) return 'bg-gray-900';
    const stageColors: Record<string, string> = {
      'individual-thought': 'bg-blue-900 border-blue-800 text-blue-100',
      'mutual-reflection': 'bg-green-900 border-green-800 text-green-100',
      'mutual-reflection-summary': 'bg-blue-900 border-blue-800 text-blue-100',
      'conflict-resolution': 'bg-yellow-900 border-yellow-800 text-yellow-100',
      'conflict-resolution-summary': 'bg-yellow-900 border-yellow-800 text-yellow-100',
      'synthesis-attempt': 'bg-purple-900 border-purple-800 text-purple-100',
      'synthesis-attempt-summary': 'bg-purple-900 border-purple-800 text-purple-100',
      'output-generation': 'bg-indigo-900 border-indigo-800 text-indigo-100',
      'finalize': 'bg-green-900 border-green-800 text-green-100',
      'facilitator': 'bg-amber-900 border-amber-800 text-amber-100',
      'voting': 'bg-indigo-900 border-indigo-800 text-indigo-100',
      'perspective-shift': 'bg-purple-900 border-purple-800 text-purple-100',
      'deep-dive': 'bg-blue-900 border-blue-800 text-blue-100',
      'clarification': 'bg-yellow-900 border-yellow-800 text-yellow-100',
      'consensus-check': 'bg-teal-900 border-teal-800 text-teal-100'
    };
    return stageColors[stage] || 'bg-gray-900';
  };

  const getAgentColor = (agentId: string) => {
    if (!availableAgents) return '#ccc';
    const agent = availableAgents.find(a => a.id === agentId);
    return agent?.color || '#ccc';
  };

  const groupMessagesByStage = (messages: Message[]) => {
    const groups: { stage?: DialogueStage; messages: Message[] }[] = [];
    let currentGroup: { stage?: DialogueStage; messages: Message[] } = { messages: [] };

    // すべてのメッセージを表示する（シーケンス番号によるフィルタリングを無効化）
    // All messages should be displayed regardless of their sequence number
    messages.forEach(message => {
      if (message.stage && message.stage !== currentGroup.stage) {
        if (currentGroup.messages.length > 0) {
          groups.push(currentGroup);
        }
        currentGroup = { stage: message.stage, messages: [message] };
      } else {
        currentGroup.messages.push(message);
      }
    });

    if (currentGroup.messages.length > 0) {
      groups.push(currentGroup);
    }

    return groups;
  };

  const messageGroups = groupMessagesByStage(filteredMessages);

  // ステージサマリーを表示する関数
  const renderStageSummary = (stage: DialogueStage) => {
    if (!session.stageSummaries) return null;

    const currentSequenceNumber = session.sequenceNumber || 1;
    const summary = session.stageSummaries.find(s =>
      s.stage === stage && s.sequenceNumber === currentSequenceNumber
    );
    if (!summary || summary.summary.length === 0) return null;

    return (
      <div className="bg-gray-800 border-l-4 border-blue-500 p-4 mb-4 rounded">
        <h4 className="text-sm font-semibold text-blue-300 mb-2">
          📋 {getStageLabel(stage)} - サマリー (Sequence {currentSequenceNumber})
        </h4>
        <div className="space-y-2">
          {summary.summary.map((item, index) => (
            <div key={index} className="text-sm text-gray-300">
              <span className="font-medium text-gray-200">• {item.speaker}:</span> {item.position}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // サマライズ結果をシステムメッセージとして表示する関数
  const renderSummarizeMessage = (stage: DialogueStage) => {
    if (!session.stageSummaries) return null;

    const currentSequenceNumber = session.sequenceNumber || 1;
    const summary = session.stageSummaries.find(s =>
      s.stage === stage && s.sequenceNumber === currentSequenceNumber
    );
    if (!summary || summary.summary.length === 0) return null;

    const summaryContent = summary.summary.map(item =>
      `**${item.speaker}**: ${item.position}`
    ).join('\n\n');

    const systemMessage: Message = {
      id: `summary-${stage}-${currentSequenceNumber}`,
      agentId: 'system',
      content: `## 📋 ${getStageLabel(stage)} - サマリー\n\n${summaryContent}`,
      timestamp: summary.timestamp,
      role: 'system',
      stage: stage
    };

    return (
      <div key={systemMessage.id} className="mb-4">
        <div className="flex items-start space-x-3">
          <div className="flex-shrink-0">
            <div className="w-8 h-8 bg-gray-600 rounded-full flex items-center justify-center">
              <span className="text-sm">⚙️</span>
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center space-x-2 mb-2">
              <span className="text-sm font-medium text-gray-400">System</span>
              <span className="text-xs text-gray-500">
                {formatTimestamp(systemMessage.timestamp)}
              </span>
            </div>
            <div className="bg-gray-800 border-l-4 border-blue-500 p-4 rounded">
              {renderMessageContent(systemMessage.content ?? '')}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Agent ID をすべて名前に一括置換する関数
  const replaceAgentIdsWithNames = (content: string): string => {
    if (!content || !availableAgents) return content;
    let replaced = content;
    availableAgents.forEach(agent => {
      const regex = new RegExp(agent.id, 'g');
      replaced = replaced.replace(regex, agent.name);
    });
    return replaced;
  };

  const renderMessageContent = (content: string) => {
    try {
      // Agent ID を名前に置換
      const replacedContent = replaceAgentIdsWithNames(content);
      // 基本的なMarkdownの安全性チェック
      if (!replacedContent || typeof replacedContent !== 'string') {
        return <span className="text-gray-400 italic">[Empty or invalid content]</span>;
      }
      try {
        return (<ReactMarkdown>{replacedContent}</ReactMarkdown>)
      }
      catch (e) {
        // 安全なMarkdownのみを使用
        return (
          <ReactMarkdown
            remarkPlugins={[]}
            rehypePlugins={[]}
            components={{
              // 基本的なコンポーネントのみを許可
              p: ({ children }) => <p className="mb-3 text-[var(--yui-ink)]">{children}</p>,
              h1: ({ children }) => <h1 className="text-xl font-semibold text-[var(--yui-ink)] my-4 border-b border-[var(--yui-border)] pb-2">{children}</h1>,
              h2: ({ children }) => <h2 className="text-lg font-semibold text-[var(--yui-ink)] my-3 border-b border-[var(--yui-border)] pb-1">{children}</h2>,
              h3: ({ children }) => <h3 className="text-base font-semibold text-[var(--yui-ink)] my-2">{children}</h3>,
              h4: ({ children }) => <h4 className="text-sm font-semibold text-[var(--yui-ink)] my-2">{children}</h4>,
              h5: ({ children }) => <h5 className="text-sm font-medium text-[var(--yui-ink)] my-1">{children}</h5>,
              h6: ({ children }) => <h6 className="text-xs font-medium text-[var(--yui-ink-muted)] my-1">{children}</h6>,
              strong: ({ children }) => <strong className="font-semibold text-[var(--yui-ink)]">{children}</strong>,
              em: ({ children }) => <em className="italic text-[var(--yui-ink-muted)]">{children}</em>,
              code: ({ children }) => <code className="bg-[var(--yui-surface-subtle)] px-1.5 py-0.5 text-xs text-[var(--yui-ink)] rounded overflow-x-auto whitespace-pre-wrap break-words">{children}</code>,
              pre: ({ children }) => <pre className="bg-[var(--yui-surface-subtle)] border border-[var(--yui-border)] p-4 overflow-x-auto text-sm text-[var(--yui-ink)] rounded-xl mb-3 whitespace-pre-wrap break-words">{children}</pre>,
              blockquote: ({ children }) => <blockquote className="border-s-2 border-[var(--yui-accent)] pl-4 py-2 my-3 bg-[var(--yui-surface-subtle)] rounded-r-xl text-[var(--yui-ink-muted)]">{children}</blockquote>,
              ul: ({ children }) => <ul className="list-disc list-inside space-y-1 my-3 text-[var(--yui-ink)]">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal list-inside space-y-1 my-3 text-[var(--yui-ink)]">{children}</ol>,
              li: ({ children }) => <li className="text-[var(--yui-ink)]">{children}</li>,
              hr: () => <hr className="border-[var(--yui-border)] my-4" />,
              br: () => <br />,
              table: () => <div className="bg-[var(--yui-surface-subtle)] p-4 rounded-xl mb-3 text-[var(--yui-ink-muted)]">[Table content]</div>,
              thead: () => null,
              tbody: () => null,
              tr: () => null,
              th: () => null,
              td: () => null,
              a: () => <span className="text-[var(--yui-accent)]">[Link]</span>,
              img: () => <span className="text-[var(--yui-ink-subtle)]">[Image]</span>,
              div: ({ children }) => <div className="text-[var(--yui-ink)]">{children}</div>,
              span: ({ children }) => <span className="text-[var(--yui-ink)]">{children}</span>
            }}
          >
            {replacedContent}
          </ReactMarkdown>
        );
      }
    } catch (error) {
      console.error('[MessagesView] Error rendering markdown content:', error);
      const replacedContent = replaceAgentIdsWithNames(content);
      return (
        <div className="whitespace-pre-wrap text-[var(--yui-ink)]">
          {replacedContent}
        </div>
      );
    }
  };

  // デバッグ用: session.sequenceOutputFilesの値をログ出力
  console.log('[MessagesView] session.sequenceOutputFiles:', session.sequenceOutputFiles);
  console.log('[MessagesView] session.outputFileName:', session.outputFileName);
  console.log('[MessagesView] session.sequenceOutputFiles keys:', session.sequenceOutputFiles ? Object.keys(session.sequenceOutputFiles) : 'undefined');
  console.log('[MessagesView] session.sequenceOutputFiles length:', session.sequenceOutputFiles ? Object.keys(session.sequenceOutputFiles).length : 0);

  // デバッグ用: メッセージとシーケンス番号のログ出力
  console.log('[MessagesView] session.sequenceNumber:', session.sequenceNumber);
  console.log('[MessagesView] messages count:', messages.length);
  console.log('[MessagesView] messages with sequence numbers:', messages.map(m => ({
    id: m.id,
    role: m.role,
    agentId: m.agentId,
    sequenceNumber: m.sequenceNumber,
    stage: m.stage
  })));
  console.log('[MessagesView] messages with sequenceNumber 2:', messages.filter(m => m.sequenceNumber === 2).map(m => ({
    id: m.id,
    role: m.role,
    agentId: m.agentId,
    content: m.content?.substring(0, 100) + '...'
  })));

  return (
    <div className="h-full overflow-y-auto px-4 py-6" ref={messagesContainerRef} onScroll={handleScroll}>
      <div className="max-w-3xl mx-auto space-y-6">
        {filteredMessages.length === 0 ? (
          <div className="text-center py-14">
            <p className="text-sm text-[var(--yui-ink-subtle)]">
              {showAgentsOnly && messages.length > 0
                ? 'No agent messages in this session.'
                : 'No messages yet. Start a conversation!'}
            </p>
          </div>
        ) : (
          <>
            {messageGroups.map((group, groupIndex) => {
              return (
                <div key={groupIndex} className="space-y-4">
                  {group.stage && (
                    <div className="flex items-center gap-3 pt-2">
                      <span className="h-px flex-1 bg-[var(--yui-border)]" />
                      <h3 className="text-xs font-medium tracking-wide px-3 py-1 rounded-full yui-surface-subtle border border-[var(--yui-border)] text-[var(--yui-ink-muted)]">
                        {getStageLabel(group.stage)}
                      </h3>
                      <span className="h-px flex-1 bg-[var(--yui-border)]" />
                    </div>
                  )}
                  {group.messages.map((message) => {
                    let avatar: React.ReactNode;
                    let name = '';
                    let accentColor = 'var(--yui-accent)';
                    let nameStyle: React.CSSProperties | undefined;

                    if (message.role === 'system') {
                      avatar = <span className="text-xs">⚙️</span>;
                      name = 'System';
                      accentColor = 'var(--yui-accent)';
                    } else if (message.role === 'facilitator' || message.agentId === 'facilitator-001') {
                      avatar = <span className="text-xs">🧭</span>;
                      name = 'ファシリテーター';
                      accentColor = 'var(--yui-warm)';
                    } else if (message.role === 'consensus') {
                      avatar = <span className="text-xs">📊</span>;
                      name = 'コンセンサス分析';
                      accentColor = 'var(--yui-sage)';
                    } else if (message.role === 'agent') {
                      avatar = getAgentAvatar(message.agentId);
                      name = getAgentName(message.agentId);
                      const agentColor = getAgentColor(message.agentId);
                      accentColor = agentColor;
                      nameStyle = { color: `color-mix(in oklch, ${agentColor} 72%, var(--yui-ink))` };
                    } else if (message.role === 'user') {
                      avatar = getUserAvatar();
                      name = 'You';
                      accentColor = 'var(--yui-accent)';
                    }

                    const isUser = message.role === 'user';
                    const bubbleStyle: React.CSSProperties = isUser
                      ? {
                          background: 'var(--yui-accent-soft)',
                          borderColor: 'var(--yui-border)'
                        }
                      : {
                          background: `color-mix(in oklch, ${accentColor} 7%, var(--yui-surface-elevated))`,
                          borderColor: 'var(--yui-border)',
                          borderInlineStartColor: accentColor
                        };

                    return (
                      <div
                        key={message.id}
                        className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
                      >
                        <div className="flex-shrink-0 pt-0.5">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-sm border border-[var(--yui-border)]"
                            style={{
                              background: `color-mix(in oklch, ${accentColor} 16%, var(--yui-surface-solid))`
                            }}
                          >
                            {avatar}
                          </div>
                        </div>
                        <div className={`flex-1 min-w-0 ${isUser ? 'max-w-[85%]' : ''}`}>
                          <div className={`flex items-baseline gap-2 mb-1.5 ${isUser ? 'justify-end' : ''}`}>
                            <span className="text-xs font-semibold tracking-wide text-[var(--yui-ink)]" style={nameStyle}>
                              {name}
                            </span>
                            <span className="text-[11px] text-[var(--yui-ink-subtle)]">
                              {formatTimestamp(message.timestamp)}
                            </span>
                          </div>
                          <div
                            className={`yui-prose px-4 py-3.5 rounded-2xl border ${isUser ? '' : 'border-s-2'}`}
                            style={bubbleStyle}
                          >
                            {renderMessageContent(message.content ?? '')}
                            {/* 投票情報 */}
                            {message.metadata?.voteFor && (
                              <div className="mt-3 pt-2.5 border-t border-[var(--yui-border)] space-y-1.5">
                                <div className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--yui-accent-soft)] text-xs text-[var(--yui-accent-ink)] font-medium">
                                  投票: {getAgentName(message.metadata.voteFor)}
                                </div>
                                {message.metadata.voteReasoning && (
                                  <div className="text-xs text-[var(--yui-ink-muted)] bg-[var(--yui-surface-subtle)] px-3 py-1.5 rounded-xl">
                                    <strong>理由:</strong> {message.metadata.voteReasoning}
                                  </div>
                                )}
                                {message.metadata.voteSection && !message.metadata.voteReasoning && (
                                  <div className="text-xs text-[var(--yui-ink-muted)] bg-[var(--yui-surface-subtle)] px-3 py-1.5 rounded-xl">
                                    <strong>投票内容:</strong> {message.metadata.voteSection}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};

export default MessagesView; 