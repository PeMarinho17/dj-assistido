# Gera css/icons.css: ícones SVG simples usados como máscara (cor = currentColor).
import urllib.parse, sys
S = 'fill="none" stroke="#000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
F = 'fill="#000"'
I = {
 'play': f'<path {F} d="M7 4.6c0-.8.9-1.3 1.6-.9l11 6.9c.7.4.7 1.4 0 1.8l-11 6.9c-.7.4-1.6-.1-1.6-.9z"/>',
 'pause': f'<rect {F} x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect {F} x="14" y="4" width="4.5" height="16" rx="1.2"/>',
 'stop': f'<rect {F} x="5" y="5" width="14" height="14" rx="2.5"/>',
 'rec': f'<circle {F} cx="12" cy="12" r="7"/>',
 'folder': f'<path {S} d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
 'headphones': f'<path {S} d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect {F} x="3" y="13.5" width="5" height="7.5" rx="2"/><rect {F} x="16" y="13.5" width="5" height="7.5" rx="2"/>',
 'download': f'<path {S} d="M12 4v11m-5-5 5 5 5-5M4.5 19.5h15"/>',
 'history': f'<path {S} d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4h4M12 7.5V12l3 2"/>',
 'sos': f'<circle {S} cx="12" cy="12" r="8.5"/><circle {S} cx="12" cy="12" r="3.5"/><path {S} d="m5.9 5.9 3.6 3.6m5 5 3.6 3.6m0-12.2-3.6 3.6m-5 5-3.6 3.6"/>',
 'bulb': f'<path {S} d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
 'sparkle': f'<path {F} d="M12 2.5c.5 4.6 2.9 7 7.5 7.5-4.6.5-7 2.9-7.5 7.5-.5-4.6-2.9-7-7.5-7.5 4.6-.5 7-2.9 7.5-7.5z"/><path {F} d="M19 15c.2 1.9 1.1 2.8 3 3-1.9.2-2.8 1.1-3 3-.2-1.9-1.1-2.8-3-3 1.9-.2 2.8-1.1 3-3z"/>',
 'skip': f'<path {F} d="M5 5.4c0-.8.9-1.3 1.6-.8l8.6 5.8c.6.4.6 1.3 0 1.7l-8.6 5.8c-.7.5-1.6 0-1.6-.8z"/><rect {F} x="16.5" y="4.5" width="3" height="15" rx="1.2"/>',
 'hold': f'<circle {S} cx="12" cy="12" r="9"/><path {S} d="M10 8.5v7m4-7v7"/>',
 'release': f'<circle {S} cx="12" cy="12" r="9"/><path {F} d="M10 8.3v7.4c0 .5.5.8.9.5l5.4-3.7c.4-.2.4-.8 0-1l-5.4-3.7c-.4-.3-.9 0-.9.5z"/>',
 'lock': f'<rect {S} x="5" y="10.5" width="14" height="10" rx="2.5"/><path {S} d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
 'plus': f'<path {S} d="M12 5v14M5 12h14"/>',
 'close': f'<path {S} d="m6 6 12 12M18 6 6 18"/>',
 'copy': f'<rect {S} x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path {S} d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
 'trash': f'<path {S} d="M4 7h16m-10 4v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7"/>',
 'sliders': f'<path {S} d="M6 3.5v17m6-17v17m6-17v17"/><rect {F} x="3.5" y="13" width="5" height="3.5" rx="1"/><rect {F} x="9.5" y="6" width="5" height="3.5" rx="1"/><rect {F} x="15.5" y="11" width="5" height="3.5" rx="1"/>',
 'music': f'<path {S} d="M9 18V5.5l11-2V16"/><circle {F} cx="6.5" cy="18" r="3"/><circle {F} cx="17.5" cy="16" r="3"/>',
 'infinity': f'<path {S} d="M8 8c-2.2 0-4 1.8-4 4s1.8 4 4 4c3.5 0 4.5-8 8-8 2.2 0 4 1.8 4 4s-1.8 4-4 4c-3.5 0-4.5-8-8-8z"/>',
 'mix': f'<path {S} d="M3.5 7.5h3c4 0 7 9 11 9h3m0 0-2.5-2.5m2.5 2.5-2.5 2.5M3.5 16.5h3c1.6 0 3-1.4 4.2-3.2m2.6-3.6c1.2-1.2 2.5-2.2 4.2-2.2h3m0 0L18 5m2.5 2.5L18 10"/>',
 'phrase': f'<path {S} d="M4 6v12m5.3-9v6m5.4-9v12M20 9v6"/>',
 'search': f'<circle {S} cx="11" cy="11" r="6.5"/><path {S} d="m16 16 4.5 4.5"/>',
 'vinyl': f'<circle {S} cx="12" cy="12" r="9"/><circle {F} cx="12" cy="12" r="2.5"/><path {S} d="M12 6.5A5.5 5.5 0 0 0 6.5 12"/>',
 'visual': f'<rect {S} x="3" y="4.5" width="18" height="15" rx="3"/><circle {F} cx="9" cy="10" r="1.8"/><path {S} d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/>',
 'like': f'<path {S} d="M7 11v9H4.5A1.5 1.5 0 0 1 3 18.500v-6A1.5 1.5 0 0 1 4.500 11zm0 0 4-7.500a2.300 2.300 0 0 1 2.600 2.600L13 9.500h5.500a2 2 0 0 1 2 2.400l-1.300 6.500a2 2 0 0 1-2 1.600H7"/>',
 'dislike': f'<g transform="rotate(180 12 12)"><path {S} d="M7 11v9H4.500A1.500 1.500 0 0 1 3 18.500v-6A1.500 1.500 0 0 1 4.500 11zm0 0 4-7.500a2.300 2.300 0 0 1 2.600 2.600L13 9.500h5.500a2 2 0 0 1 2 2.400l-1.300 6.500a2 2 0 0 1-2 1.600H7"/></g>',
 'swap': f'<path {S} d="M4 8h14m0 0-3.500-3.500M18 8l-3.500 3.500M20 16H6m0 0 3.500-3.500M6 16l3.500 3.500"/>',
 'rise': f'<path {S} d="M4 19C10 19 15 15 19 5m0 0-4.500 2M19 5l1.500 4.500"/>',
 'impact': f'<path {F} d="m12 2.500 2.300 5.700 5.700-2.200-2.200 5.700 4.700 2.800-5.500 1.500.6 5.500-4.600-3.400L9 21.500l-.3-5.500-5.700-1.500 4.700-2.800L5.500 6l4.700 2.200z"/>',
 'siren': f'<path {S} d="M7 17v-5a5 5 0 0 1 10 0v5M4.500 20.500h15M12 3v1M4.800 6l.9.9m13.500-.9-.9.9M5 17h14"/>',
 'horn': f'<path {S} d="M3.500 10v4h4l9 5V5l-9 5zM20 9.500c1 1.500 1 3.500 0 5"/>',
 'brake': f'<circle {S} cx="12" cy="12" r="8.500"/><path {S} d="M12 7.500v5M12 16v.1"/>',
 'rewind': f'<path {F} d="M11.500 5.500v13L3 12zM20.500 5.500v13L12 12z"/>',
 'ear': f'<path {S} d="M7 9.500a5 5 0 0 1 10 0c0 3.500-3.500 4-3.500 7a3 3 0 0 1-5.500 1.700M9.800 10a2.200 2.200 0 0 1 4.400 0c0 1.500-1.700 1.700-1.700 3"/>',
 'check': f'<circle {S} cx="12" cy="12" r="9"/><path {S} d="m8 12.300 2.800 2.700L16 9.500"/>',
 'warning': f'<path {S} d="M12 4 2.8 19.5h18.4zM12 10v4.5"/><circle {F} cx="12" cy="17" r="1.2"/>',
}
out = ['/* Ícones (gerados): use data-icon="nome" num .btn. A cor vem do texto (currentColor). */']
for name, body in I.items():
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">{body}</svg>'
    out.append(f'[data-icon="{name}"] {{ --icon: url("data:image/svg+xml,{urllib.parse.quote(svg, safe=" =:/,.-")}"); }}')
open(sys.argv[1], 'w').write('\n'.join(out) + '\n')
print(len(I), 'ícones')
