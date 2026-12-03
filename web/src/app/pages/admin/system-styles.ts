/** Estilos comuns das abas do Sistema (cartões de número, filtros, listas de log). */
export const SYSTEM_STYLES = `
    :host {
      display: block;
    }
    .section {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
      margin: 1.25rem 0 0.6rem;
      font-size: 1rem;
    }
    .section small {
      color: var(--muted);
      font-size: 0.78rem;
      font-weight: 600;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.6rem;
    }
    .grid.three {
      grid-template-columns: repeat(3, 1fr);
    }
    .stat {
      display: grid;
      gap: 0.15rem;
      min-width: 0;
      padding: 0.85rem 0.9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .stat b {
      overflow: hidden;
      font-size: 1.3rem;
      line-height: 1.15;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .stat span {
      color: var(--muted);
      font-size: 0.78rem;
      line-height: 1.3;
    }
    .stat.dark {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .stat.dark span {
      color: rgb(235 228 225 / 75%);
    }
    .stat.warn b {
      color: var(--danger);
    }
    .filters {
      display: flex;
      gap: 0.4rem;
      margin: 0.75rem 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .filter {
      flex: none;
      padding: 0.4rem 0.85rem;
      border: 1px solid var(--sand);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
    }
    .filter.on {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--on-ink);
    }
    .chip.staff {
      padding: 0.1rem 0.55rem;
      background: var(--ink);
      color: var(--on-ink);
    }
    .tiny {
      font-size: 0.72rem;
    }
    .ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .nowrap {
      white-space: nowrap;
    }
    .mono {
      font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
      font-size: 0.8rem;
    }
    .list {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .list > li:not(.empty) {
      min-width: 0;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--border);
      border-left: 3px solid var(--sand);
      border-radius: 6px var(--radius) var(--radius) 6px;
      background: var(--surface);
    }
    .list > li.alert {
      border-left-color: var(--danger);
    }
    .list > li.warn {
      border-left-color: var(--warn);
    }
    .list > li.ok {
      border-left-color: var(--ok);
    }
    .row-top {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
    }
    .spacer {
      flex: 1;
    }
    .strong {
      font-weight: 700;
    }
    .more {
      margin-top: 0.75rem;
    }
    .end-btn {
      flex: none;
      padding: 0.3rem 0.7rem;
      border: 1px solid var(--sand);
      border-radius: 999px;
      background: var(--bg);
      color: var(--danger);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
    }
    .end-btn:disabled {
      opacity: 0.5;
      cursor: default;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
    }
    th,
    td {
      padding: 0.45rem 0.35rem;
      border-bottom: 1px solid var(--border);
      text-align: left;
      vertical-align: top;
    }
    th {
      color: var(--muted);
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    td.num,
    th.num {
      text-align: right;
      white-space: nowrap;
    }
    .table-card {
      overflow-x: auto;
      padding: 0.25rem 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
`;
