# Regenerates the flat logo SVGs.
TEAL, TEAL_DARK, GLASS, SILVER, GREY, INK = '#0f6e6e', '#0c2a2d', '#9ccbc7', '#8d969b', '#5f686d', '#14474a'

def mark(d=TEAL, a=SILVER, bar=GREY, glass=GLASS, gap='#ffffff', profiles=True):
    bars = ''.join(
        f'<path fill="{bar}" d="M{420+(y-170)*0.52:.0f} {y}H600V{y+46}H{444+(y-170)*0.52:.0f}Z"/>'
        f'<path fill="{gap}" d="M556 {y+11}H588V{y+35}H556Z"/>' for y in (178, 236, 294)) if profiles else ''
    return (
        f'<path fill="{d}" d="M20 20H190C300 20 360 90 360 180C360 275 290 340 185 340H20L62 290H185C255 290 304 248 304 180C304 115 258 70 185 70H20Z"/>'
        f'<g fill="{glass}"><path d="M46 88H152V173H46Z"/><path d="M164 88H185C238 88 278 120 284 173H164Z"/>'
        f'<path d="M46 187H152V272H46Z"/><path d="M164 187H284C280 240 240 272 185 272H164Z"/></g>'
        f'{bars}'
        f'<path fill="{a}" stroke="{gap}" stroke-width="14" paint-order="stroke" d="M228 340L364 66H398L540 340H470L381 164L347 232H416L442 282H322L293 340Z"/>')

def svg(vb, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="De Aks Be Glass and Aluminium">{body}</svg>\n'

font = "font-family=\"Montserrat, 'Segoe UI', Arial, sans-serif\" text-anchor=\"middle\""
words = (
    f'<text x="450" y="458" {font} font-size="48" textLength="860" lengthAdjust="spacingAndGlyphs"><tspan fill="{INK}" font-weight="700">DE AKS BE</tspan><tspan fill="{GREY}"> GLASS &amp; ALUMINIUM</tspan></text>'
    f'<text x="450" y="506" {font} font-size="24" fill="{GREY}" textLength="620" lengthAdjust="spacingAndGlyphs">INSTALLATION &amp; MAINTENANCE CO. L.L.C S.O.C</text>'
    f'<path stroke="{SILVER}" stroke-width="2" d="M20 498H120M780 498H880"/>'
    f'<text x="450" y="550" {font} font-size="28" fill="{GREY}" direction="rtl">دي اكس بي للزجاج وأعمال الألمنيوم وصيانتها ذ.م.م ش.ش.و</text>')

files = {
    'mark.svg': svg('0 0 620 360', mark()),
    'logo-full.svg': svg('0 0 900 575', f'<g transform="translate(140 10)">{mark()}</g>{words}'),
    'favicon.svg': svg('0 0 64 64', f'<rect width="64" height="64" rx="14" fill="{TEAL_DARK}"/><g transform="translate(4.5 14.5) scale(.1035)">{mark("#1aa39c", "#ffffff", GREY, GLASS, TEAL_DARK, profiles=False)}</g>'),
    'app-icon.svg': svg('0 0 512 512', f'<rect width="512" height="512" rx="112" fill="{TEAL_DARK}"/><g transform="translate(46 135) scale(.675)">{mark("#1aa39c", "#e6eaec", "#aab3b8", GLASS, TEAL_DARK)}</g>'),
}
import pathlib
here = pathlib.Path(__file__).parent
for name, text in files.items():
    (here / name).write_text(text, encoding='utf-8')
sizes = ''.join(f'<img src="app-icon.svg" width="{s}">' for s in (192, 96, 48, 32, 16))
(here / 'preview.html').write_text(
    '<!doctype html><meta charset="utf-8"><body style="margin:0;padding:30px;background:#fff;width:940px">'
    '<img src="logo-full.svg" width="900"><div style="display:flex;gap:30px;align-items:end;margin-top:30px">'
    f'{sizes}' + ''.join(f'<img src="favicon.svg" width="{s}">' for s in (96, 48, 32, 16)) + '</div>', encoding='utf-8')
