"""Builds sfx-forge.html, the studio on a page of its own, from the copy that lives in index.html."""
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / 'index.html').read_text(encoding='utf-8').replace('\r', '')
def grab(a, b):
    i = s.index(a); return s[i:s.index(b, i)]
tpl = grab('<template id="forgeTemplate">\n', '</template>').split('\n', 1)[1]
core = grab('function forgeDSP(){', '// What the studio may do in the game') + grab('// The synth presets, and what each', 'function audLoad(src)')
kit = 'const FXK={};\n' + grab('const METAL=[[1,1,1]', '// Sounds the player made in SFX Forge')
page = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>SFX Forge</title>\n'
        '<!-- Built from index.html by tools/build-sfx-forge.py. Change it there. -->\n</head>\n<body>\n' + tpl + '<script>\n(()=>{\n' + core + kit +
        'initForgeUI(window,null,null,null,{names:()=>Object.keys(FXK),open:n=>FORGE.record(n,FXK[n][3],1)});\n})();\n</script>\n</body>\n</html>\n')
(root / 'sfx-forge.html').write_text(page, encoding='utf-8')
