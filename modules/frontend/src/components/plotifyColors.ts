/** Colors readable on every background of the given mode, light mode uses defaults of Plotly */
export function plotifyColors(mode: 'light' | 'dark') {
    return {
        text: mode === 'dark' ? 'rgba(255, 255, 255, 0.7)' : undefined,
        grid: mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : undefined,
    };
}
