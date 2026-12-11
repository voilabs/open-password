from pathlib import Path
import json
import os
from pypdf import PdfReader, PdfWriter
from PIL import Image, ImageDraw

out = Path(os.environ['CAMPAIGN_OUTPUT']) if os.environ.get('CAMPAIGN_OUTPUT') else Path(__file__).parent / 'output'
packets = json.loads((out / 'localizations.json').read_text(encoding='utf8'))
results = []
imports = []
for platform, expected in [('google-play',5),('app-store',5),('play-feature',1)]:
    parts = out / 'pdf-parts' / platform
    if not all((parts / (p['locale']+'.pdf')).exists() for p in packets):
        print(f'{platform}: waiting for PDF parts', flush=True)
        continue
    writer = PdfWriter()
    for packet in packets:
        file = parts / (packet['locale']+'.pdf')
        reader = PdfReader(file)
        if len(reader.pages) != expected:
            raise ValueError(f'{file}: expected {expected} pages, got {len(reader.pages)}')
        writer.append(reader)
    writer.compress_identical_objects(remove_identicals=True, remove_orphans=True)
    target = out / (platform+'-55-locales.pdf')
    writer.write(target)
    results.append({'platform':platform,'pages':len(writer.pages),'bytes':target.stat().st_size})
    print(results[-1],flush=True)
    import_dir = out / 'canva-import'
    import_dir.mkdir(exist_ok=True)
    for start in range(0,len(packets),10):
        group = packets[start:start+10]
        batch = PdfWriter()
        for packet in group:
            batch.append(parts / (packet['locale']+'.pdf'))
        batch.compress_identical_objects(remove_identicals=True, remove_orphans=True)
        filename=f'{platform}-{start//10+1:02d}.pdf'
        batch.write(import_dir/filename)
        imports.append({'platform':platform,'file':filename,'locales':[p['locale'] for p in group],'pages':len(batch.pages),'bytes':(import_dir/filename).stat().st_size})

for platform in ['google-play','app-store','play-feature']:
    locales = ['tr','en','de','ar','hi','ja','am']
    count = 1 if platform=='play-feature' else 5
    thumb_w = 190
    thumb_h = 93 if count==1 else (338 if platform=='google-play' else 413)
    sheet = Image.new('RGB',(count*thumb_w,len(locales)*(thumb_h+24)), '#dedee5')
    draw = ImageDraw.Draw(sheet)
    for row,locale in enumerate(locales):
        y=row*(thumb_h+24)
        draw.text((8,y+5),locale,fill='black')
        for i in range(count):
            filename='feature.png' if count==1 else f'shot-{i+1}.png'
            source=out/platform/locale/filename
            if source.exists():
                img=Image.open(source).convert('RGB').resize((thumb_w,thumb_h))
                sheet.paste(img,(i*thumb_w,y+24))
    sheet.save(out/(platform+'-review.jpg'),quality=90)
(out/'pdf-validation.json').write_text(json.dumps(results,indent=2),encoding='utf8')
(out/'canva-import-manifest.json').write_text(json.dumps(imports,indent=2),encoding='utf8')
