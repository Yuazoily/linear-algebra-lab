import type { ChapterUIHelpers, Mat, VecN } from '../core/types';

function clampNum(v: number, min?: number, max?: number): number {
  let out = v;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return out;
}

function defaultFormat(v: number, step: number): string {
  const decimals =
    step >= 1
      ? 0
      : Math.min(4, Math.max(1, Math.ceil(-Math.log10(Math.abs(step)))));
  const rounded = Number(v.toFixed(decimals));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

let uidCounter = 0;
function nextId(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${uidCounter}`;
}

export function createChapterUIHelpers(): ChapterUIHelpers {
  return {
    createSection(parent: HTMLElement, title: string): HTMLElement {
      const section = document.createElement('section');
      section.className = 'ctrl-section';

      const heading = document.createElement('h4');
      heading.className = 'ctrl-section-title';
      heading.textContent = title;
      section.appendChild(heading);

      const body = document.createElement('div');
      body.className = 'ctrl-section-body';
      section.appendChild(body);

      parent.appendChild(section);
      return body;
    },

    createSlider(parent, opts) {
      const id = nextId('slider');
      const root = document.createElement('div');
      root.className = 'ctrl-row ctrl-slider';

      const header = document.createElement('div');
      header.className = 'ctrl-slider-header';

      const labelEl = document.createElement('label');
      labelEl.className = 'ctrl-label';
      labelEl.htmlFor = id;
      labelEl.textContent = opts.label;

      const valueEl = document.createElement('span');
      valueEl.className = 'ctrl-value';

      const formatVal = (v: number): string => {
        const text = opts.format ? opts.format(v) : defaultFormat(v, opts.step);
        return opts.unit ? `${text} ${opts.unit}` : text;
      };

      header.appendChild(labelEl);
      header.appendChild(valueEl);

      const input = document.createElement('input');
      input.id = id;
      input.type = 'range';
      input.className = 'ctrl-range';
      input.min = String(opts.min);
      input.max = String(opts.max);
      input.step = String(opts.step);
      input.value = String(opts.value);
      valueEl.textContent = formatVal(opts.value);

      input.addEventListener('input', () => {
        const v = Number(input.value);
        valueEl.textContent = formatVal(v);
        opts.onChange(v);
      });

      root.appendChild(header);
      root.appendChild(input);
      parent.appendChild(root);

      return {
        root,
        setValue(v: number): void {
          const clamped = clampNum(v, opts.min, opts.max);
          input.value = String(clamped);
          valueEl.textContent = formatVal(clamped);
        },
      };
    },

    createToggle(parent, opts) {
      const id = nextId('toggle');
      const root = document.createElement('label');
      root.className = 'ctrl-row ctrl-toggle';
      root.htmlFor = id;

      const labelText = document.createElement('span');
      labelText.className = 'ctrl-label';
      labelText.textContent = opts.label;

      const wrapper = document.createElement('span');
      wrapper.className = 'ctrl-switch';

      const input = document.createElement('input');
      input.id = id;
      input.type = 'checkbox';
      input.className = 'ctrl-switch-input';
      input.checked = opts.checked;

      const track = document.createElement('span');
      track.className = 'ctrl-switch-track';
      track.setAttribute('aria-hidden', 'true');

      input.addEventListener('change', () => {
        opts.onChange(input.checked);
      });

      wrapper.appendChild(input);
      wrapper.appendChild(track);
      root.appendChild(labelText);
      root.appendChild(wrapper);
      parent.appendChild(root);

      return {
        root,
        setChecked(c: boolean): void {
          input.checked = c;
        },
      };
    },

    createButtonGroup(parent, buttons) {
      const root = document.createElement('div');
      root.className = 'ctrl-row ctrl-btn-group';
      const btnMap = new Map<string, HTMLButtonElement>();

      for (const btn of buttons) {
        const el = document.createElement('button');
        el.type = 'button';
        const variant = btn.variant ?? 'secondary';
        el.className = `ctrl-btn ctrl-btn-${variant}`;
        el.dataset.btnId = btn.id;
        el.textContent = btn.label;
        el.setAttribute('aria-pressed', 'false');
        el.addEventListener('click', () => {
          btn.onClick();
        });
        btnMap.set(btn.id, el);
        root.appendChild(el);
      }

      parent.appendChild(root);

      return {
        root,
        setActive(id: string): void {
          for (const [btnId, el] of btnMap) {
            const active = btnId === id;
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-pressed', active ? 'true' : 'false');
          }
        },
      };
    },

    createSegmentedControl(parent, opts) {
      const root = document.createElement('div');
      root.className = 'ctrl-row ctrl-segmented-wrap';

      if (opts.label) {
        const labelEl = document.createElement('span');
        labelEl.className = 'ctrl-label';
        labelEl.textContent = opts.label;
        root.appendChild(labelEl);
      }

      const group = document.createElement('div');
      group.className = 'ctrl-segmented';
      group.setAttribute('role', 'group');
      if (opts.label) {
        group.setAttribute('aria-label', opts.label);
      }

      const btnMap = new Map<string, HTMLButtonElement>();
      let currentValue = opts.value;

      const updateActive = (val: string): void => {
        currentValue = val;
        for (const [optVal, el] of btnMap) {
          const active = optVal === val;
          el.classList.toggle('is-active', active);
          el.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
      };

      for (const option of opts.options) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ctrl-seg-btn';
        el.dataset.value = option.value;
        el.textContent = option.label;
        el.addEventListener('click', () => {
          if (currentValue === option.value) return;
          updateActive(option.value);
          opts.onChange(option.value);
        });
        btnMap.set(option.value, el);
        group.appendChild(el);
      }

      updateActive(opts.value);
      root.appendChild(group);
      parent.appendChild(root);

      return {
        root,
        setValue(v: string): void {
          updateActive(v);
        },
      };
    },

    createMatrixInput(parent, opts) {
      const root = document.createElement('div');
      root.className = 'ctrl-row ctrl-matrix-wrap';

      const labelEl = document.createElement('div');
      labelEl.className = 'ctrl-label';
      labelEl.textContent = opts.label;
      root.appendChild(labelEl);

      const bracket = document.createElement('div');
      bracket.className = 'ctrl-matrix-bracket';

      const grid = document.createElement('div');
      grid.className = 'ctrl-matrix-grid';
      bracket.appendChild(grid);
      root.appendChild(bracket);
      parent.appendChild(root);

      let state: Mat = opts.matrix.map((row) => [...row]);
      let inputs: HTMLInputElement[][] = [];
      let numRows = 0;
      let numCols = 0;

      const step = opts.step ?? 0.25;

      const buildGrid = (m: Mat): void => {
        grid.innerHTML = '';
        state = m.map((row) => [...row]);
        numRows = state.length;
        numCols = state[0]?.length ?? 0;
        inputs = [];

        grid.style.gridTemplateColumns = `repeat(${Math.max(1, numCols)}, minmax(0, 1fr))`;

        for (let r = 0; r < numRows; r++) {
          const rowInputs: HTMLInputElement[] = [];
          for (let c = 0; c < numCols; c++) {
            const input = document.createElement('input');
            input.type = 'number';
            input.className = 'ctrl-num-input';
            input.step = String(step);
            if (opts.min !== undefined) input.min = String(opts.min);
            if (opts.max !== undefined) input.max = String(opts.max);
            input.value = String(state[r][c]);
            input.setAttribute('aria-label', `${opts.label} [${r + 1},${c + 1}]`);

            const commit = (): void => {
              const parsed = Number(input.value);
              if (!Number.isFinite(parsed)) {
                input.value = String(state[r][c]);
                return;
              }
              const clamped = clampNum(parsed, opts.min, opts.max);
              state[r][c] = clamped;
              if (clamped !== parsed) {
                input.value = String(clamped);
              }
              opts.onChange(state.map((row) => [...row]));
            };

            input.addEventListener('change', commit);
            input.addEventListener('input', () => {
              if (input.value === '' || input.value === '-' || input.value === '.') {
                return;
              }
              const parsed = Number(input.value);
              if (Number.isFinite(parsed)) {
                state[r][c] = clampNum(parsed, opts.min, opts.max);
                opts.onChange(state.map((row) => [...row]));
              }
            });

            rowInputs.push(input);
            grid.appendChild(input);
          }
          inputs.push(rowInputs);
        }
      };

      buildGrid(opts.matrix);

      return {
        root,
        setMatrix(m: Mat): void {
          const nextRows = m.length;
          const nextCols = m[0]?.length ?? 0;
          if (nextRows !== numRows || nextCols !== numCols) {
            buildGrid(m);
            return;
          }
          state = m.map((row) => [...row]);
          for (let r = 0; r < nextRows; r++) {
            for (let c = 0; c < nextCols; c++) {
              const cell = inputs[r]?.[c];
              if (cell) {
                cell.value = String(state[r][c]);
              }
            }
          }
        },
      };
    },

    createVectorInput(parent, opts) {
      const root = document.createElement('div');
      root.className = 'ctrl-row ctrl-vector-wrap';

      const labelEl = document.createElement('div');
      labelEl.className = 'ctrl-label';
      labelEl.textContent = opts.label;
      root.appendChild(labelEl);

      const bracket = document.createElement('div');
      bracket.className = 'ctrl-matrix-bracket ctrl-vector-bracket';

      const grid = document.createElement('div');
      grid.className = 'ctrl-vector-grid';
      bracket.appendChild(grid);
      root.appendChild(bracket);
      parent.appendChild(root);

      let state: VecN = [...opts.vector];
      let inputs: HTMLInputElement[] = [];
      let dim = 0;

      const step = opts.step ?? 0.25;

      const buildGrid = (v: VecN): void => {
        grid.innerHTML = '';
        state = [...v];
        dim = state.length;
        inputs = [];

        grid.style.gridTemplateColumns = `repeat(${Math.max(1, dim)}, minmax(0, 1fr))`;

        for (let i = 0; i < dim; i++) {
          const input = document.createElement('input');
          input.type = 'number';
          input.className = 'ctrl-num-input';
          input.step = String(step);
          if (opts.min !== undefined) input.min = String(opts.min);
          if (opts.max !== undefined) input.max = String(opts.max);
          input.value = String(state[i]);
          input.setAttribute('aria-label', `${opts.label} [${i + 1}]`);

          const commit = (): void => {
            const parsed = Number(input.value);
            if (!Number.isFinite(parsed)) {
              input.value = String(state[i]);
              return;
            }
            const clamped = clampNum(parsed, opts.min, opts.max);
            state[i] = clamped;
            if (clamped !== parsed) {
              input.value = String(clamped);
            }
            opts.onChange([...state]);
          };

          input.addEventListener('change', commit);
          input.addEventListener('input', () => {
            if (input.value === '' || input.value === '-' || input.value === '.') {
              return;
            }
            const parsed = Number(input.value);
            if (Number.isFinite(parsed)) {
              state[i] = clampNum(parsed, opts.min, opts.max);
              opts.onChange([...state]);
            }
          });

          inputs.push(input);
          grid.appendChild(input);
        }
      };

      buildGrid(opts.vector);

      return {
        root,
        setVector(v: VecN): void {
          if (v.length !== dim) {
            buildGrid(v);
            return;
          }
          state = [...v];
          for (let i = 0; i < v.length; i++) {
            const cell = inputs[i];
            if (cell) {
              cell.value = String(state[i]);
            }
          }
        },
      };
    },
  };
}
