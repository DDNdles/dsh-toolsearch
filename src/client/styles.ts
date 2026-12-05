export const TOOLSEARCH_CSS = `
.dts{color:var(--dsw-alias-label-primary);font-family:inherit}
:where(.dts button){font:inherit;color:inherit;cursor:pointer}
:where(.dts button:disabled){opacity:.55;cursor:not-allowed}
.dts-settings-page{display:flex;flex-direction:column;gap:16px;max-width:780px;padding:4px 0 28px}
.dts-settings-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.dts-settings-head h2{margin:0;font-size:18px;font-weight:600;line-height:24px;color:var(--dsw-alias-label-primary)}
.dts-settings-head p{margin:4px 0 0;font-size:13px;line-height:19px;color:var(--dsw-alias-label-secondary)}
.dts-saved-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:500;color:var(--dsw-alias-state-success-primary,#16a34a);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a34a) 12%,transparent)}
.dts-error-banner{padding:10px 12px;border-radius:8px;font-size:12.5px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-danger-primary,#dc2626) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#dc2626) 8%,transparent);color:var(--dsw-alias-state-danger-primary,#dc2626)}
.dts-card{border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-base));overflow:visible}
.dts-stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:14px 16px}
.dts-stat-box{padding:10px 12px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base)}
.dts-stat-label{font-size:11.5px;color:var(--dsw-alias-label-secondary);line-height:16px}
.dts-stat-value{margin-top:4px;font-size:18px;font-weight:600;line-height:22px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.dts-stat-accent{color:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-meter-bar-wrap{padding:0 16px 14px;display:flex;flex-direction:column;gap:6px}
.dts-meter-meta{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dts-meter-track{height:6px;border-radius:999px;background:var(--dsw-alias-fill-tsp-secondary,rgba(128,128,128,.16));overflow:hidden}
.dts-meter-fill{height:100%;border-radius:999px;background:var(--dsw-alias-state-business-primary,#3a7be0);transition:width .25s ease}
.dts-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,260px);gap:16px;align-items:center;padding:14px 16px;border-top:.5px solid var(--dsw-alias-border-l2)}
.dts-row:first-child{border-top:0}
.dts-row-copy{min-width:0}
.dts-row-label{font-size:14px;font-weight:500;line-height:20px;color:var(--dsw-alias-label-primary)}
.dts-row-desc{margin:4px 0 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dts-row-note{margin:6px 0 0;font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.dts-row-control{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;width:100%}
.dts-select-rich{position:relative;width:100%;max-width:260px}
.dts-select-trigger{width:100%;min-height:36px;padding:6px 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;transition:border-color .15s,background .15s}
.dts-select-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
.dts-select-trigger[aria-expanded=true]{border-color:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-select-trigger-main{display:inline-flex;align-items:center;gap:7px;min-width:0;flex:1}
.dts-select-trigger-icon{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-label-secondary)}
.dts-select-trigger-label{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dts-select-chevron{flex:none;color:var(--dsw-alias-label-secondary);transition:transform .15s}
.dts-select-trigger[aria-expanded=true] .dts-select-chevron{transform:rotate(180deg)}
.dts-select-popover{position:absolute;top:calc(100% + 4px);right:0;width:276px;max-width:min(310px,calc(100vw - 48px));z-index:30;padding:4px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));box-shadow:var(--dsw-elevation-prominent,0 10px 28px rgba(0,0,0,.28));display:flex;flex-direction:column;gap:2px}
.dts-select-popover[hidden]{display:none}
.dts-select-option{width:100%;border:0;border-radius:var(--dsw-radius-md,7px);background:transparent;padding:8px 9px;display:flex;align-items:flex-start;gap:8px;text-align:left;transition:background .12s}
.dts-select-option:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dts-select-option.is-active{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#3a7be0) 10%,transparent)}
.dts-select-option-icon{flex:none;margin-top:2px;display:inline-flex;color:var(--dsw-alias-label-secondary)}
.dts-select-option.is-active .dts-select-option-icon{color:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-select-option-body{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.dts-select-option-top{display:flex;align-items:center;gap:6px}
.dts-select-option-title{font-size:13px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-primary)}
.dts-select-option-desc{font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary);white-space:normal}
.dts-select-option-check{flex:none;margin-top:2px;color:var(--dsw-alias-state-business-primary,#3a7be0);display:inline-flex}
.dts-default-tag{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;font-size:10px;font-weight:500;background:var(--dsw-alias-fill-tsp-secondary);color:var(--dsw-alias-label-secondary)}
.dts-stepper{display:inline-flex;align-items:center;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);overflow:hidden}
.dts-stepper-btn{width:32px;height:32px;border:0;background:transparent;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-primary)}
.dts-stepper-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dts-stepper-val{min-width:38px;text-align:center;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.dts-toggle{position:relative;width:40px;height:22px;border-radius:999px;border:0;padding:0;background:var(--dsw-alias-fill-tsp-secondary,rgba(128,128,128,.28));transition:background .15s}
.dts-toggle[aria-checked=true]{background:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-toggle-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.22);transition:transform .15s}
.dts-toggle[aria-checked=true] .dts-toggle-knob{transform:translateX(18px)}
.dts-section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}
.dts-section-head h3{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dts-section-head p{margin:3px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dts-block{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.dts-search-row{display:flex;gap:8px;align-items:center}
.dts-input{flex:1;min-width:0;height:34px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.dts-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-btn{height:34px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);font-size:12.5px;font-weight:500;display:inline-flex;align-items:center;gap:6px}
.dts-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dts-btn-primary{border-color:var(--dsw-alias-state-business-primary,#3a7be0);background:var(--dsw-alias-state-business-primary,#3a7be0);color:#fff}
.dts-btn-primary:hover:not(:disabled){filter:brightness(1.06)}
.dts-tabs{display:flex;gap:6px;flex-wrap:wrap}
.dts-tab{height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dts-tab.is-active{border-color:var(--dsw-alias-state-business-primary,#3a7be0);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#3a7be0) 12%,transparent);color:var(--dsw-alias-state-business-primary,#3a7be0);font-weight:500}
.dts-tool-list{display:flex;flex-direction:column;gap:6px;max-height:360px;overflow-y:auto;padding-right:2px}
.dts-tool-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base)}
.dts-tool-main{min-width:0;flex:1}
.dts-tool-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dts-tool-name{font-size:13px;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--dsw-alias-label-primary)}
.dts-badge{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:4px;font-size:10.5px;font-weight:500}
.dts-badge-deferred{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#3a7be0) 12%,transparent);color:var(--dsw-alias-state-business-primary,#3a7be0)}
.dts-badge-resident{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a34a) 12%,transparent);color:var(--dsw-alias-state-success-primary,#16a34a)}
.dts-badge-cat{background:var(--dsw-alias-fill-tsp-secondary,rgba(128,128,128,.14));color:var(--dsw-alias-label-secondary)}
.dts-tool-desc{margin:3px 0 0;font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.dts-tool-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}
.dts-pin-group{display:inline-flex;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;overflow:hidden;flex:none}
.dts-pin-btn{border:0;background:transparent;padding:4px 7px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dts-pin-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dts-pin-btn.is-active{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#3a7be0) 14%,transparent);color:var(--dsw-alias-state-business-primary,#3a7be0);font-weight:600}
.dts-empty{margin:0;font-size:12.5px;color:var(--dsw-alias-label-tertiary);text-align:center;padding:16px 0}
@media(max-width:640px){.dts-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dts-row{grid-template-columns:1fr;gap:10px}.dts-row-control{justify-content:flex-start}.dts-select-rich{max-width:none}.dts-select-popover{left:0;right:auto;width:100%}}
`;
