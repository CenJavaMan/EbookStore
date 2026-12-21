/**
 * Styles shared by the owner's home page and the sales view. Written with Payload's CSS variables (so light and
 * dark both work) plus the brand colours defined in custom.scss (--cs-primary and friends).
 */
const CSS = `
.cs-home, .cs-sales { display: flex; flex-direction: column; gap: 1.75rem; padding-bottom: 2.5rem; }
.cs-home h1, .cs-sales h1 { margin: 0; font-size: 2rem; line-height: 1.15; }
.cs-home h2, .cs-sales h2 { margin: 0; font-size: 1.25rem; }
.cs-sales h3 { margin: 0.25rem 0 0; font-size: 1rem; font-weight: 600; }
.cs-home section, .cs-sales section { display: flex; flex-direction: column; gap: 0.85rem; }
.cs-home__hello { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; }
.cs-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; }
.cs-row { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
.cs-muted { color: var(--theme-elevation-600); font-size: 0.85rem; margin: 0; }
.cs-link { color: var(--cs-primary); font-weight: 600; font-size: 0.9rem; text-decoration: none; white-space: nowrap; }
.cs-link:hover { text-decoration: underline; }
.cs-all { margin: 0.5rem 0 0 !important; font-size: 0.8rem !important; text-transform: uppercase; letter-spacing: 0.06em; color: var(--theme-elevation-600); font-family: inherit !important; }
.cs-note { border-top: 1px solid var(--theme-elevation-150); padding-top: 1rem; }
.cs-empty { padding: 2rem; text-align: center; border: 1px dashed var(--theme-elevation-250); border-radius: var(--style-radius-m); color: var(--theme-elevation-600); }
.cs-ok { margin: 0; padding: 0.9rem 1rem; border-radius: var(--style-radius-m); background: var(--theme-success-50); color: var(--theme-success-700); font-weight: 500; }

.cs-button { display: inline-flex; align-items: center; height: 2.4rem; padding: 0 1.1rem; border-radius: 999px; border: 0; background: var(--cs-primary); color: var(--cs-on-primary); font: inherit; font-size: 0.9rem; font-weight: 600; text-decoration: none; cursor: pointer; }
.cs-button:hover { background: var(--cs-primary-hover); }

.cs-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 0.75rem; }
.cs-action { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.9rem 1.1rem; border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); background: var(--theme-elevation-50); color: var(--theme-text); text-decoration: none; transition: border-color 0.15s, transform 0.15s; }
.cs-action:hover { border-color: var(--cs-primary); transform: translateY(-1px); }
.cs-action__title { font-weight: 700; font-size: 1.02rem; }
.cs-action:first-child { background: var(--cs-primary); border-color: var(--cs-primary); color: var(--cs-on-primary); }
.cs-action:first-child .cs-muted { color: inherit; opacity: 0.85; }

/* Cards share the row and wrap without leaving holes; the figure shrinks with its card instead of touching the edge. */
.cs-cards { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.cs-card { border: 1px solid var(--theme-elevation-150); background: var(--theme-elevation-50); border-radius: var(--style-radius-m); padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: 0.3rem; flex: 1 1 160px; min-width: 0; container-type: inline-size; }
@media (max-width: 600px) { .cs-card { flex-basis: 140px; padding: 0.85rem 0.9rem; } }
.cs-card--lead { background: var(--cs-primary-soft); border-color: var(--cs-primary); }
.cs-card__label { font-size: 0.74rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
.cs-card__value { font-size: clamp(1rem, 11.5cqi, 1.55rem); white-space: nowrap; font-weight: 700; font-variant-numeric: tabular-nums; font-family: var(--font-fraunces, Georgia), Georgia, serif; }

.cs-columns { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; }
@media (min-width: 1100px) { .cs-columns { grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); } }
.cs-panel { border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); padding: 1.1rem 1.25rem; background: var(--theme-elevation-50); }
.cs-todo { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
.cs-todo li { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.7rem 0.9rem; border-radius: var(--style-radius-s); border-left: 4px solid var(--theme-elevation-300); background: var(--theme-elevation-0); font-size: 0.92rem; }
.cs-todo--warn { border-left-color: var(--theme-warning-500) !important; }
.cs-todo--info { border-left-color: var(--cs-primary) !important; }

.cs-periods { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.cs-periods a, .cs-periods button { display: inline-flex; align-items: center; height: 2.2rem; padding: 0 1rem; border-radius: 999px; border: 1px solid var(--theme-elevation-200); background: var(--theme-elevation-0); color: var(--theme-text); font: inherit; font-size: 0.88rem; text-decoration: none; cursor: pointer; }
.cs-periods a:hover, .cs-periods button:hover { border-color: var(--cs-primary); }
.cs-periods .is-active { background: var(--cs-primary); border-color: var(--cs-primary); color: var(--cs-on-primary); font-weight: 600; }
.cs-range { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-left: auto; font-size: 0.85rem; }
.cs-range input { height: 2.2rem; padding: 0 0.5rem; border-radius: var(--style-radius-s); border: 1px solid var(--theme-elevation-200); background: var(--theme-input-bg, var(--theme-elevation-0)); color: var(--theme-text); }

.cs-chartgrid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.9rem; }
@media (min-width: 1100px) { .cs-chartgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.cs-home .cs-chartcard, .cs-sales .cs-chartcard { border: 1px solid var(--theme-elevation-150); border-radius: var(--style-radius-m); padding: 1rem 1.1rem; background: var(--theme-elevation-50); gap: 0.75rem; min-width: 0; }
.cs-chartcard h3 { margin: 0; font-size: 1rem; font-weight: 700; }

.cs-legend { display: flex; flex-wrap: wrap; gap: 1rem; list-style: none; margin: 0 0 0.5rem; padding: 0; font-size: 0.8rem; color: var(--theme-elevation-700); }
.cs-legend li { display: flex; align-items: center; gap: 0.4rem; }
.cs-legend span { width: 0.7rem; height: 0.7rem; border-radius: 2px; }

.cs-col__frame { display: flex; gap: 0.4rem; padding-top: 0.6rem; }
.cs-col__yaxis { position: relative; width: 3.6rem; height: 11rem; flex-shrink: 0; font-size: 0.7rem; color: var(--theme-elevation-600); font-variant-numeric: tabular-nums; }
.cs-col__yaxis span { position: absolute; right: 0; transform: translateY(50%); white-space: nowrap; }
.cs-col__plot { position: relative; flex: 1; min-width: 0; height: 11rem; outline: none; }
.cs-col__plot:focus-visible { outline: var(--accessibility-outline); outline-offset: 4px; }
.cs-col__grid { position: absolute; left: 0; right: 0; height: 1px; background: var(--theme-elevation-150); }
.cs-col__slots { position: absolute; inset: 0; display: flex; align-items: stretch; gap: 2px; }
.cs-col__slot { flex: 1; min-width: 0; display: flex; align-items: flex-end; justify-content: center; border-radius: 4px 4px 0 0; }
.cs-col__slot.is-active { background: var(--theme-elevation-100); }
.cs-col__stack { display: flex; flex-direction: column-reverse; gap: 2px; width: 100%; max-width: 24px; min-height: 2px; border-radius: 4px 4px 0 0; overflow: hidden; }
.cs-col__stack span { flex-basis: 0; min-height: 1px; }
.cs-col__x { display: flex; gap: 2px; margin: 0.3rem 0 0 4rem; font-size: 0.7rem; color: var(--theme-elevation-600); }
.cs-col__x span { flex: 1; min-width: 0; display: flex; justify-content: center; height: 1rem; }
.cs-col__x b { font-weight: 400; white-space: nowrap; }

.cs-tip { position: absolute; top: -0.4rem; z-index: 2; display: flex; flex-direction: column; gap: 0.15rem; padding: 0.45rem 0.65rem; border-radius: var(--style-radius-s); border: 1px solid var(--theme-elevation-200); background: var(--theme-elevation-0); box-shadow: 0 6px 18px rgb(0 0 0 / 0.14); font-size: 0.78rem; white-space: nowrap; pointer-events: none; }
.cs-tip__title { color: var(--theme-elevation-600); }
.cs-tip__row { display: flex; align-items: center; gap: 0.4rem; }
.cs-tip__row strong { font-size: 0.9rem; }
.cs-tip__key { width: 0.75rem; height: 2px; }

.cs-data { margin-top: 0.4rem; font-size: 0.82rem; }
.cs-data summary { cursor: pointer; color: var(--cs-primary); font-weight: 600; }
.cs-data table { margin-top: 0.4rem; }

.cs-bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.55rem; }
.cs-bars li { display: grid; grid-template-columns: minmax(6rem, 13rem) minmax(0, 1fr) auto; align-items: center; gap: 0.7rem; font-size: 0.88rem; }
.cs-bars__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-bars__track { display: block; height: 10px; }
.cs-bars__bar { display: block; height: 10px; min-width: 0; border-radius: 0 4px 4px 0; background: var(--cs-series-1); }
.cs-bars__value { font-variant-numeric: tabular-nums; color: var(--theme-elevation-700); white-space: nowrap; }

.cs-scroll { overflow-x: auto; max-width: 100%; }
.cs-columns > * { min-width: 0; }
.cs-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; align-items: start; }
@media (min-width: 1100px) { .cs-form { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); } }
.cs-form__column { display: flex; flex-direction: column; gap: 1.25rem; border: 0; margin: 0; padding: 0; min-width: 0; }
.cs-sales .cs-form section, .cs-form details { display: flex; flex-direction: column; gap: 1rem; }
.cs-form details summary { cursor: pointer; font-weight: 700; }
.cs-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 0.9rem; }
.cs-field { display: flex; flex-direction: column; gap: 0.35rem; }
.cs-field__label { font-weight: 600; font-size: 0.9rem; }
.cs-form input:not([type='checkbox']):not([type='file']), .cs-form textarea { width: 100%; padding: 0.55rem 0.75rem; border-radius: var(--style-radius-s); border: 1px solid var(--theme-elevation-200); background: var(--theme-input-bg, var(--theme-elevation-0)); color: var(--theme-text); font: inherit; }
.cs-form input:focus-visible, .cs-form textarea:focus-visible { outline: var(--accessibility-outline); outline-offset: 1px; }
.cs-error { color: var(--theme-error-600); font-size: 0.82rem; font-weight: 600; }
.cs-alert { margin: 0; padding: 0.7rem 0.9rem; border-radius: var(--style-radius-s); background: var(--theme-error-100); color: var(--theme-error-750); font-size: 0.9rem; }
.cs-chips { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.cs-chip { display: inline-flex; align-items: center; padding: 0.3rem 0.85rem; border-radius: 999px; border: 1px solid var(--theme-elevation-200); font-size: 0.85rem; cursor: pointer; }
.cs-chip input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.cs-chip:focus-within { outline: var(--accessibility-outline); }
.cs-chip.is-on { background: var(--cs-primary); border-color: var(--cs-primary); color: var(--cs-on-primary); }
.cs-drop { position: relative; display: flex; align-items: center; gap: 0.9rem; min-height: 4.75rem; padding: 0.8rem 1rem; border: 2px dashed var(--theme-elevation-250); border-radius: var(--style-radius-m); background: var(--theme-elevation-0); cursor: pointer; transition: border-color 0.15s, background-color 0.15s; }
.cs-drop:hover, .cs-drop.is-over { border-color: var(--cs-primary); background: var(--cs-primary-soft); }
.cs-drop.has-file { border-style: solid; border-color: var(--theme-success-500); }
.cs-drop input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.cs-drop:focus-within { outline: var(--accessibility-outline); }
.cs-drop__preview { width: 3rem; height: 4.5rem; object-fit: cover; border-radius: 4px; flex-shrink: 0; }
.cs-drop__text { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.cs-progress { height: 6px; border-radius: 3px; background: var(--theme-elevation-150); overflow: hidden; }
.cs-progress span { display: block; height: 100%; background: var(--cs-primary); transition: width 0.2s; }
.cs-progress span.is-failed { background: var(--theme-error-500); }
.cs-check-line { display: flex; gap: 0.7rem; align-items: flex-start; cursor: pointer; }
.cs-check-line input { width: 1.1rem; height: 1.1rem; margin-top: 0.15rem; accent-color: var(--cs-primary); }
.cs-check-line span span { display: block; }
.cs-button--wide { justify-content: center; width: 100%; height: 2.9rem; font-size: 1rem; }
.cs-secondary { display: inline-flex; align-items: center; height: 2.4rem; padding: 0 1.1rem; border-radius: 999px; border: 1px solid var(--theme-elevation-200); color: var(--theme-text); text-decoration: none; font-weight: 600; font-size: 0.9rem; }
.cs-done { display: flex; flex-direction: column; gap: 0.6rem; padding: 2rem; border: 1px solid var(--theme-success-500); border-radius: var(--style-radius-m); background: var(--theme-success-50); }
.cs-done__links { display: flex; flex-wrap: wrap; gap: 0.7rem; margin-top: 0.6rem; }

.cs-table { width: 100%; border-collapse: collapse; }
.cs-table th, .cs-table td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid var(--theme-elevation-150); vertical-align: middle; }
.cs-table th { font-size: 0.72rem; color: var(--theme-elevation-700); text-transform: uppercase; letter-spacing: 0.05em; }
.cs-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cs-table a { color: var(--cs-primary); font-weight: 600; text-decoration: none; }
.cs-table a:hover { text-decoration: underline; }
`

export const AdminStyles = () => <style dangerouslySetInnerHTML={{ __html: CSS }} />
