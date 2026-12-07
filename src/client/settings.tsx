import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  IconArchiveCheckOutlineRegular,
  IconArchiveOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCloseOutlineRegular,
  IconGaugeOutlineRegular,
  IconPlusOutlineRegular,
  IconSearchOutlineRegular,
  IconSlidersTwoOutlineRegular,
  IconSparkleRegular,
  IconWarningOutlineRegular,
  Input,
  Menu,
  Pill,
  SegmentedControl,
  Switch,
  Tag,
  Tooltip,
  type MenuItem,
  type SegmentedControlOption,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { rpc } from './rpc.js';
import type { CatalogSnapshot, CatalogToolItem } from '../host/service.js';
import type { ToolSearchSettings, ToolSearchSettingsPatch } from '../host/settings.js';
import type { DeferPolicy, ToolSearchMode } from '../core/types.js';

type Translator = (key: string, params?: Record<string, unknown>) => string;
type CatalogFilter = 'all' | 'deferred' | 'resident' | 'mcp';
type ToolOverride = 'policy' | 'pinned-resident' | 'pinned-deferred';

interface SelectOption<T extends string> {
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

function MinusGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 8H14" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

function OptionSelector<T extends string>({
  ariaLabel,
  value,
  options,
  disabled,
  defaultTag,
  onChange,
}: {
  ariaLabel: string;
  value: T;
  options: readonly SelectOption<T>[];
  disabled?: boolean;
  defaultTag?: string;
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  const menuItems = useMemo<MenuItem[]>(
    () =>
      options.map((option) => ({
        id: option.value,
        icon: option.icon,
        disabled,
        label: (
          <span className="dts-menu-option">
            <span className="dts-menu-option-head">
              <span className="dts-menu-option-title">{option.label}</span>
              {option.isDefault && defaultTag ? <Tag tone="neutral">{defaultTag}</Tag> : null}
            </span>
            <span className="dts-menu-option-desc">{option.description}</span>
          </span>
        ),
      })),
    [defaultTag, disabled, options],
  );

  return (
    <Menu
      open={open && !disabled}
      onClose={() => setOpen(false)}
      portal
      align="end"
      selectedId={value}
      listClassName="dts-option-menu"
      items={menuItems}
      onSelect={(id) => {
        setOpen(false);
        if (id !== value) onChange(id as T);
      }}
      anchor={
        <button
          type="button"
          className="dts-selector"
          aria-label={ariaLabel}
          aria-haspopup="menu"
          aria-expanded={open && !disabled}
          disabled={disabled}
          onClick={() => setOpen((current) => !current)}
        >
          <span className="dts-selector-main">
            <span className="dts-selector-icon" aria-hidden="true">
              {selected?.icon}
            </span>
            <span className="dts-selector-label">{selected?.label}</span>
          </span>
          <IconChevronDownOutlineRegular size={14} aria-hidden="true" />
        </button>
      }
    />
  );
}

function modeIcon(mode: ToolSearchMode): React.ReactNode {
  if (mode === 'auto') return <IconSparkleRegular size={14} />;
  if (mode === 'native') return <IconGaugeOutlineRegular size={14} />;
  if (mode === 'local') return <IconArchiveOutlineRegular size={14} />;
  return <IconCloseOutlineRegular size={14} />;
}

function policyIcon(policy: DeferPolicy): React.ReactNode {
  if (policy === 'core-resident') return <IconSparkleRegular size={14} />;
  if (policy === 'defer-all') return <IconArchiveCheckOutlineRegular size={14} />;
  return <IconSlidersTwoOutlineRegular size={14} />;
}

function safeDomId(name: string): string {
  return `dts-ov-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function ToolSearchSettingsSection({ ctx, t }: { ctx: any; t: Translator }) {
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [simQuery, setSimQuery] = useState('');
  const [simResults, setSimResults] = useState<any[] | null>(null);
  const [simRunning, setSimRunning] = useState(false);

  const loadSnapshot = useCallback(
    async (signal?: AbortSignal) => {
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
    },
    [ctx, t],
  );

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
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('errors.save'));
      } finally {
        setSaving(false);
      }
    },
    [ctx, loadSnapshot, t],
  );

  const handlePinOverride = useCallback(
    (tool: CatalogToolItem, target: ToolOverride) => {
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
      const res = await rpc<{ matches: any[] }>(ctx, 'testSearch', {
        query,
        maxResults: settings.maxResults,
      });
      setSimResults(Array.isArray(res?.matches) ? res.matches : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('errors.search'));
    } finally {
      setSimRunning(false);
    }
  }, [ctx, settings.maxResults, simQuery, t]);

  const modeOptions = useMemo<SelectOption<ToolSearchMode>[]>(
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

  const policyOptions = useMemo<SelectOption<DeferPolicy>[]>(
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

  const overrideOptions = useMemo<readonly SegmentedControlOption<ToolOverride>[]>(
    () => [
      { value: 'policy', label: t('catalog.override.policy') },
      { value: 'pinned-resident', label: t('catalog.override.resident') },
      { value: 'pinned-deferred', label: t('catalog.override.deferred') },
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

  return (
    <div className="dts" data-testid="dsh-toolsearch-settings">
      {error ? (
        <div className="dts-inline-alert" role="alert">
          <IconWarningOutlineRegular size={14} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="dts-row">
        <div className="dts-row-title">{t('settings.mode.title')}</div>
        <div className="dts-row-controls">
          <OptionSelector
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
        <div className="dts-row-title">{t('settings.policy.title')}</div>
        <div className="dts-row-controls">
          <OptionSelector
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
        <div className="dts-row-title">{t('settings.maxResults.title')}</div>
        <div className="dts-row-controls">
          <div className="dts-stepper">
            <Button
              variant="outline"
              size="sm"
              className="dts-stepper-btn"
              aria-label={t('settings.maxResults.decrease')}
              disabled={saving || settings.maxResults <= 1}
              icon={<MinusGlyph />}
              onClick={() => void patchSettings({ maxResults: Math.max(1, settings.maxResults - 1) })}
            />
            <span className="dts-stepper-val">{settings.maxResults}</span>
            <Button
              variant="outline"
              size="sm"
              className="dts-stepper-btn"
              aria-label={t('settings.maxResults.increase')}
              disabled={saving || settings.maxResults >= 30}
              icon={<IconPlusOutlineRegular size={14} />}
              onClick={() => void patchSettings({ maxResults: Math.min(30, settings.maxResults + 1) })}
            />
          </div>
        </div>
      </div>

      <div className="dts-row">
        <div className="dts-row-title">{t('settings.subagents.title')}</div>
        <div className="dts-row-controls">
          <Switch
            checked={settings.applyToSubagents}
            disabled={saving}
            label={t('settings.subagents.title')}
            onChange={(applyToSubagents) => void patchSettings({ applyToSubagents })}
          />
        </div>
      </div>

      <div className="dts-row">
        <div className="dts-row-title">{t('settings.announce.title')}</div>
        <div className="dts-row-controls">
          <Switch
            checked={settings.announceInContext}
            disabled={saving}
            label={t('settings.announce.title')}
            onChange={(announceInContext) => void patchSettings({ announceInContext })}
          />
        </div>
      </div>

      <div className="dts-section">
        <div className="dts-section-heading">{t('simulator.title')}</div>
        <div className="dts-search-row">
          <Input
            type="text"
            className="dts-input-grow"
            icon={<IconSearchOutlineRegular size={14} />}
            value={simQuery}
            placeholder={t('simulator.placeholder')}
            aria-label={t('simulator.title')}
            onChange={(event) => setSimQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void runSimulation();
            }}
          />
          <Button
            variant="primary"
            size="sm"
            className="dts-sim-btn"
            icon={<IconSearchOutlineRegular size={14} />}
            disabled={simRunning}
            onClick={() => void runSimulation()}
          >
            {t('simulator.run')}
          </Button>
        </div>

        {simResults !== null ? (
          simResults.length === 0 ? (
            <div className="dts-empty">{t('simulator.empty')}</div>
          ) : (
            <div className="dts-tool-list">
              {simResults.map((match) => (
                <div key={match.name} className="dts-tool-row">
                  <div className="dts-tool-meta">
                    <Tooltip
                      label={match.description ?? ''}
                      side="top"
                      delayMs={350}
                      maxWidth={320}
                      portal
                      disabled={!match.description}
                    >
                      <span className="dts-tool-name">{match.name}</span>
                    </Tooltip>
                    <Tag tone="info">
                      {match.reason} · {match.score}
                    </Tag>
                    <Tag tone="neutral">{t(`catalog.category.${match.category}`)}</Tag>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>

      <div className="dts-section is-last">
        <div className="dts-section-heading">{t('catalog.title')}</div>
        <div className="dts-catalog-controls">
          <Input
            type="search"
            className="dts-input-grow"
            icon={<IconSearchOutlineRegular size={14} />}
            value={catalogSearch}
            placeholder={t('catalog.filterPlaceholder')}
            aria-label={t('catalog.filterPlaceholder')}
            onChange={(event) => setCatalogSearch(event.target.value)}
          />
          <div className="dts-pill-row" role="group" aria-label={t('catalog.title')}>
            {(['all', 'deferred', 'resident', 'mcp'] as CatalogFilter[]).map((tab) => (
              <Pill
                key={tab}
                active={catalogFilter === tab}
                aria-pressed={catalogFilter === tab}
                onClick={() => setCatalogFilter(tab)}
              >
                {t(`catalog.filter.${tab}`)}
              </Pill>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="dts-empty">{t('settings.loading')}</div>
        ) : filteredTools.length === 0 ? (
          <div className="dts-empty">{t('catalog.empty')}</div>
        ) : (
          <div className="dts-tool-list">
            {filteredTools.map((tool) => (
              <div key={tool.name} className="dts-tool-row">
                <div className="dts-tool-meta">
                  <Tooltip
                    label={tool.description ?? ''}
                    side="top"
                    delayMs={350}
                    maxWidth={320}
                    portal
                    disabled={!tool.description}
                  >
                    <span className="dts-tool-name">{tool.name}</span>
                  </Tooltip>
                  <Tag tone={tool.deferred ? 'info' : 'success'}>
                    {tool.deferred ? t('catalog.state.deferred') : t('catalog.state.resident')}
                  </Tag>
                  <Tag tone="neutral">{t(`catalog.category.${tool.category}`)}</Tag>
                </div>

                <SegmentedControl<ToolOverride>
                  id={safeDomId(tool.name)}
                  className="dts-override-control"
                  label={tool.name}
                  value={tool.override}
                  disabled={saving}
                  options={overrideOptions}
                  onChange={(next) => handlePinOverride(tool, next)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
