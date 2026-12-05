import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleOff,
  Filter,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { rpc } from './rpc.js';
import type { CatalogSnapshot, CatalogToolItem } from '../host/service.js';
import type { ToolSearchSettings, ToolSearchSettingsPatch } from '../host/settings.js';
import type { DeferPolicy, ToolSearchMode } from '../core/types.js';

type Translator = (key: string, params?: Record<string, unknown>) => string;

interface RichOption<T extends string> {
  value: T;
  label: string;
  description: string;
  icon: React.ReactNode;
  isDefault?: boolean;
}

const DEFAULT_SETTINGS: ToolSearchSettings = {
  mode: 'auto',
  deferPolicy: 'core-resident',
  maxResults: 5,
  applyToSubagents: true,
  announceInContext: true,
  alwaysLoad: [],
  alwaysDefer: [],
};

function RichSelect<T extends string>({
  ariaLabel,
  value,
  options,
  disabled,
  defaultTag,
  onChange,
}: {
  ariaLabel: string;
  value: T;
  options: readonly RichOption<T>[];
  disabled?: boolean;
  defaultTag?: string;
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="dts-select-rich" ref={rootRef}>
      <button
        type="button"
        className="dts-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="dts-select-trigger-main">
          <span className="dts-select-trigger-icon" aria-hidden="true">{selected?.icon}</span>
          <span className="dts-select-trigger-label">{selected?.label}</span>
        </span>
        <ChevronDown size={14} className="dts-select-chevron" aria-hidden="true" />
      </button>
      <div className="dts-select-popover" role="radiogroup" aria-label={ariaLabel} hidden={!open}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              className={`dts-select-option ${active ? 'is-active' : ''}`.trim()}
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                if (option.value !== value) onChange(option.value);
              }}
            >
              <span className="dts-select-option-icon" aria-hidden="true">{option.icon}</span>
              <span className="dts-select-option-body">
                <span className="dts-select-option-top">
                  <span className="dts-select-option-title">{option.label}</span>
                  {option.isDefault && defaultTag ? (
                    <span className="dts-default-tag">{defaultTag}</span>
                  ) : null}
                </span>
                <span className="dts-select-option-desc">{option.description}</span>
              </span>
              {active ? (
                <span className="dts-select-option-check" aria-hidden="true">
                  <Check size={14} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function modeIcon(mode: ToolSearchMode): React.ReactNode {
  if (mode === 'auto') return <Sparkles size={15} />;
  if (mode === 'native') return <Zap size={15} />;
  if (mode === 'local') return <Layers size={15} />;
  return <CircleOff size={15} />;
}

function policyIcon(policy: DeferPolicy): React.ReactNode {
  if (policy === 'core-resident') return <Sparkles size={15} />;
  if (policy === 'defer-all') return <Zap size={15} />;
  return <Filter size={15} />;
}

type CatalogFilter = 'all' | 'deferred' | 'resident' | 'mcp';

export function ToolSearchSettingsSection({ ctx, t }: { ctx: any; t: Translator }) {
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');

  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [simQuery, setSimQuery] = useState('');
  const [simResults, setSimResults] = useState<any[] | null>(null);
  const [simRunning, setSimRunning] = useState(false);

  const loadSnapshot = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await rpc<CatalogSnapshot>(ctx, 'catalog', {}, signal);
      if (signal?.aborted) return;
      setSnapshot(data);
      setError('');
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof Error ? cause.message : t('errors.load'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [ctx, t]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSnapshot(controller.signal);
    return () => controller.abort();
  }, [loadSnapshot]);

  const settings = snapshot?.settings ?? DEFAULT_SETTINGS;

  const patchSettings = useCallback(
    async (patch: ToolSearchSettingsPatch) => {
      setSaving(true);
      setError('');
      try {
        await rpc(ctx, 'updateSettings', patch as Record<string, unknown>);
        await loadSnapshot();
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1800);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('errors.save'));
      } finally {
        setSaving(false);
      }
    },
    [ctx, loadSnapshot, t],
  );

  const handlePinOverride = useCallback(
    (tool: CatalogToolItem, target: 'policy' | 'pinned-resident' | 'pinned-deferred') => {
      const nextLoad = settings.alwaysLoad.filter((item) => item !== tool.name);
      const nextDefer = settings.alwaysDefer.filter((item) => item !== tool.name);
      if (target === 'pinned-resident') nextLoad.push(tool.name);
      if (target === 'pinned-deferred') nextDefer.push(tool.name);
      void patchSettings({ alwaysLoad: nextLoad, alwaysDefer: nextDefer });
    },
    [patchSettings, settings.alwaysDefer, settings.alwaysLoad],
  );

  const runSimulation = useCallback(async () => {
    const query = simQuery.trim();
    if (!query) {
      setSimResults([]);
      return;
    }
    setSimRunning(true);
    try {
      const res = await rpc<{ matches: any[] }>(ctx, 'testSearch', { query, maxResults: settings.maxResults });
      setSimResults(Array.isArray(res?.matches) ? res.matches : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('errors.search'));
    } finally {
      setSimRunning(false);
    }
  }, [ctx, settings.maxResults, simQuery, t]);

  const modeOptions = useMemo<RichOption<ToolSearchMode>[]>(
    () => [
      {
        value: 'auto',
        label: t('settings.mode.auto.label'),
        description: t('settings.mode.auto.desc'),
        icon: modeIcon('auto'),
        isDefault: true,
      },
      {
        value: 'native',
        label: t('settings.mode.native.label'),
        description: t('settings.mode.native.desc'),
        icon: modeIcon('native'),
      },
      {
        value: 'local',
        label: t('settings.mode.local.label'),
        description: t('settings.mode.local.desc'),
        icon: modeIcon('local'),
      },
      {
        value: 'off',
        label: t('settings.mode.off.label'),
        description: t('settings.mode.off.desc'),
        icon: modeIcon('off'),
      },
    ],
    [t],
  );

  const policyOptions = useMemo<RichOption<DeferPolicy>[]>(
    () => [
      {
        value: 'core-resident',
        label: t('settings.policy.coreResident.label'),
        description: t('settings.policy.coreResident.desc'),
        icon: policyIcon('core-resident'),
        isDefault: true,
      },
      {
        value: 'defer-all',
        label: t('settings.policy.deferAll.label'),
        description: t('settings.policy.deferAll.desc'),
        icon: policyIcon('defer-all'),
      },
      {
        value: 'mcp-and-extensions',
        label: t('settings.policy.mcpExtensions.label'),
        description: t('settings.policy.mcpExtensions.desc'),
        icon: policyIcon('mcp-and-extensions'),
      },
    ],
    [t],
  );

  const filteredTools = useMemo(() => {
    const list = snapshot?.tools ?? [];
    const needle = catalogSearch.trim().toLowerCase();
    return list.filter((tool) => {
      if (catalogFilter === 'deferred' && !tool.deferred) return false;
      if (catalogFilter === 'resident' && tool.deferred) return false;
      if (catalogFilter === 'mcp' && tool.category !== 'mcp') return false;
      if (!needle) return true;
      return (
        tool.name.toLowerCase().includes(needle) ||
        tool.description.toLowerCase().includes(needle) ||
        (tool.searchHint?.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [catalogFilter, catalogSearch, snapshot?.tools]);

  const savings = snapshot?.savings;

  return (
    <div className="dts dts-settings-page" data-testid="dsh-toolsearch-settings">
      <div className="dts-settings-head">
        <div>
          <h2>{t('settings.title')}</h2>
          <p>{t('settings.subtitle')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {savedNotice ? (
            <span className="dts-saved-pill">
              <Check size={13} />
              {t('settings.saved')}
            </span>
          ) : null}
          <button type="button" className="dts-btn" onClick={() => void loadSnapshot()} disabled={loading}>
            <RefreshCw size={13} />
            {t('settings.refresh')}
          </button>
        </div>
      </div>

      {error ? <div className="dts-error-banner">{error}</div> : null}

      {savings ? (
        <div className="dts-card">
          <div className="dts-stats-grid">
            <div className="dts-stat-box">
              <div className="dts-stat-label">{t('stats.totalTools')}</div>
              <div className="dts-stat-value">{savings.totalTools}</div>
            </div>
            <div className="dts-stat-box">
              <div className="dts-stat-label">{t('stats.deferredTools')}</div>
              <div className="dts-stat-value dts-stat-accent">{savings.deferredCount}</div>
            </div>
            <div className="dts-stat-box">
              <div className="dts-stat-label">{t('stats.residentTools')}</div>
              <div className="dts-stat-value">{savings.residentCount}</div>
            </div>
            <div className="dts-stat-box">
              <div className="dts-stat-label">{t('stats.tokenSavings')}</div>
              <div className="dts-stat-value dts-stat-accent">-{savings.savedPercent}%</div>
            </div>
          </div>
          <div className="dts-meter-bar-wrap">
            <div className="dts-meter-meta">
              <span>{t('stats.schemaEstimate')}</span>
              <span>
                ~{savings.baselineTokens.toLocaleString()} → ~{savings.initialTokens.toLocaleString()} tokens
              </span>
            </div>
            <div className="dts-meter-track">
              <div
                className="dts-meter-fill"
                style={{ width: `${Math.min(100, Math.max(0, savings.savedPercent))}%` }}
              />
            </div>
          </div>
        </div>
      ) : null}

      <div className="dts-card">
        <div className="dts-row">
          <div className="dts-row-copy">
            <div className="dts-row-label">{t('settings.mode.title')}</div>
            <p className="dts-row-desc">{t('settings.mode.description')}</p>
            <p className="dts-row-note">{t('settings.mode.cacheNote')}</p>
          </div>
          <div className="dts-row-control">
            <RichSelect
              ariaLabel={t('settings.mode.title')}
              value={settings.mode}
              options={modeOptions}
              disabled={saving}
              defaultTag={t('settings.defaultTag')}
              onChange={(mode) => void patchSettings({ mode })}
            />
          </div>
        </div>

        <div className="dts-row">
          <div className="dts-row-copy">
            <div className="dts-row-label">{t('settings.policy.title')}</div>
            <p className="dts-row-desc">{t('settings.policy.description')}</p>
          </div>
          <div className="dts-row-control">
            <RichSelect
              ariaLabel={t('settings.policy.title')}
              value={settings.deferPolicy}
              options={policyOptions}
              disabled={saving || settings.mode === 'off'}
              defaultTag={t('settings.defaultTag')}
              onChange={(deferPolicy) => void patchSettings({ deferPolicy })}
            />
          </div>
        </div>

        <div className="dts-row">
          <div className="dts-row-copy">
            <div className="dts-row-label">{t('settings.maxResults.title')}</div>
            <p className="dts-row-desc">{t('settings.maxResults.description')}</p>
          </div>
          <div className="dts-row-control">
            <div className="dts-stepper">
              <button
                type="button"
                className="dts-stepper-btn"
                aria-label={t('settings.maxResults.decrease')}
                disabled={saving || settings.maxResults <= 1}
                onClick={() => void patchSettings({ maxResults: Math.max(1, settings.maxResults - 1) })}
              >
                <Minus size={14} />
              </button>
              <span className="dts-stepper-val">{settings.maxResults}</span>
              <button
                type="button"
                className="dts-stepper-btn"
                aria-label={t('settings.maxResults.increase')}
                disabled={saving || settings.maxResults >= 30}
                onClick={() => void patchSettings({ maxResults: Math.min(30, settings.maxResults + 1) })}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>

        <div className="dts-row">
          <div className="dts-row-copy">
            <div className="dts-row-label">{t('settings.subagents.title')}</div>
            <p className="dts-row-desc">{t('settings.subagents.description')}</p>
          </div>
          <div className="dts-row-control">
            <button
              type="button"
              role="switch"
              aria-checked={settings.applyToSubagents}
              aria-label={t('settings.subagents.title')}
              className="dts-toggle"
              disabled={saving}
              onClick={() => void patchSettings({ applyToSubagents: !settings.applyToSubagents })}
            >
              <span className="dts-toggle-knob" />
            </button>
          </div>
        </div>

        <div className="dts-row">
          <div className="dts-row-copy">
            <div className="dts-row-label">{t('settings.announce.title')}</div>
            <p className="dts-row-desc">{t('settings.announce.description')}</p>
          </div>
          <div className="dts-row-control">
            <button
              type="button"
              role="switch"
              aria-checked={settings.announceInContext}
              aria-label={t('settings.announce.title')}
              className="dts-toggle"
              disabled={saving}
              onClick={() => void patchSettings({ announceInContext: !settings.announceInContext })}
            >
              <span className="dts-toggle-knob" />
            </button>
          </div>
        </div>
      </div>

      <div className="dts-card">
        <div className="dts-section-head">
          <div>
            <h3>{t('simulator.title')}</h3>
            <p>{t('simulator.subtitle')}</p>
          </div>
        </div>
        <div className="dts-block">
          <div className="dts-search-row">
            <input
              type="text"
              className="dts-input"
              value={simQuery}
              placeholder={t('simulator.placeholder')}
              onChange={(event) => setSimQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void runSimulation();
              }}
            />
            <button
              type="button"
              className="dts-btn dts-btn-primary"
              disabled={simRunning}
              onClick={() => void runSimulation()}
            >
              <Search size={14} />
              {t('simulator.run')}
            </button>
          </div>
          {simResults !== null ? (
            simResults.length === 0 ? (
              <p className="dts-empty">{t('simulator.empty')}</p>
            ) : (
              <div className="dts-tool-list">
                {simResults.map((match) => (
                  <div key={match.name} className="dts-tool-item">
                    <div className="dts-tool-main">
                      <div className="dts-tool-top">
                        <span className="dts-tool-name">{match.name}</span>
                        <span className="dts-badge dts-badge-deferred">{match.reason} · {match.score}</span>
                        <span className="dts-badge dts-badge-cat">{t(`catalog.category.${match.category}`)}</span>
                      </div>
                      {match.description ? <p className="dts-tool-desc">{match.description}</p> : null}
                    </div>
                    <span className="dts-tool-meta">~{match.estimatedTokens} tok</span>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </div>
      </div>

      <div className="dts-card">
        <div className="dts-section-head">
          <div>
            <h3>{t('catalog.title')}</h3>
            <p>{t('catalog.subtitle')}</p>
          </div>
        </div>
        <div className="dts-block">
          <div className="dts-search-row">
            <input
              type="text"
              className="dts-input"
              value={catalogSearch}
              placeholder={t('catalog.filterPlaceholder')}
              onChange={(event) => setCatalogSearch(event.target.value)}
            />
          </div>
          <div className="dts-tabs">
            {(['all', 'deferred', 'resident', 'mcp'] as CatalogFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`dts-tab ${catalogFilter === tab ? 'is-active' : ''}`.trim()}
                onClick={() => setCatalogFilter(tab)}
              >
                {t(`catalog.filter.${tab}`)}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="dts-empty">{t('settings.loading')}</p>
          ) : filteredTools.length === 0 ? (
            <p className="dts-empty">{t('catalog.empty')}</p>
          ) : (
            <div className="dts-tool-list">
              {filteredTools.map((tool) => (
                <div key={tool.name} className="dts-tool-item">
                  <div className="dts-tool-main">
                    <div className="dts-tool-top">
                      <span className="dts-tool-name">{tool.name}</span>
                      <span className={`dts-badge ${tool.deferred ? 'dts-badge-deferred' : 'dts-badge-resident'}`}>
                        {tool.deferred ? t('catalog.state.deferred') : t('catalog.state.resident')}
                      </span>
                      <span className="dts-badge dts-badge-cat">
                        {t(`catalog.category.${tool.category}`)}
                      </span>
                    </div>
                    {tool.description ? <p className="dts-tool-desc">{tool.description}</p> : null}
                  </div>
                  <span className="dts-tool-meta">~{tool.estimatedTokens} tok</span>
                  <div className="dts-pin-group" role="group" aria-label={tool.name}>
                    <button
                      type="button"
                      className={`dts-pin-btn ${tool.override === 'policy' ? 'is-active' : ''}`.trim()}
                      disabled={saving}
                      onClick={() => handlePinOverride(tool, 'policy')}
                    >
                      {t('catalog.override.policy')}
                    </button>
                    <button
                      type="button"
                      className={`dts-pin-btn ${tool.override === 'pinned-resident' ? 'is-active' : ''}`.trim()}
                      disabled={saving}
                      onClick={() => handlePinOverride(tool, 'pinned-resident')}
                    >
                      {t('catalog.override.resident')}
                    </button>
                    <button
                      type="button"
                      className={`dts-pin-btn ${tool.override === 'pinned-deferred' ? 'is-active' : ''}`.trim()}
                      disabled={saving}
                      onClick={() => handlePinOverride(tool, 'pinned-deferred')}
                    >
                      {t('catalog.override.deferred')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
