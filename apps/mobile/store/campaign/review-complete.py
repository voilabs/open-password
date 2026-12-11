from pathlib import Path
import json
import os
from PIL import Image, ImageDraw
import pypdfium2 as pdfium

out=Path(os.environ['CAMPAIGN_OUTPUT']) if os.environ.get('CAMPAIGN_OUTPUT') else Path(__file__).parent/'output'/'complete'
dimensions={'google-play':(1080,1920),'app-store':(1320,2868),'play-feature':(1024,500)}
expected={'google-play':275,'app-store':275,'play-feature':55}
counts={}
for platform,size in dimensions.items():
    files=list((out/platform).glob('*/*.png'))
    counts[platform]=len(files)
    if len(files)!=expected[platform]: raise ValueError(f'Wrong PNG count: {platform}')
    for file in files:
        with Image.open(file) as image:
            if image.size!=size: raise ValueError(f'Wrong dimensions: {file}')
            # Pixel checks also catch Chromium compositing failures even when
            # the DOM reports every image as loaded.
            sample=image.convert('RGB').resize((180,round(180*size[1]/size[0])))
            pixels=list(sample.getdata())
            white=sum(1 for r,g,b in pixels if r>=237 and g>=237 and b>=242)/len(pixels)
            if white<.025: raise ValueError(f'Missing native screen pixels: {file}')
            if file.name=='shot-3.png' and out.name!='editorial':
                purple=sum(1 for r,g,b in pixels if 50<r<180 and b>r*1.3 and r>g*1.1)/len(pixels)
                if purple<.05: raise ValueError(f'Missing TOTP composition: {file}')
    locales=['tr','en','de','ar','hi','ja','ml','ta']
    n=1 if platform=='play-feature' else 5
    width=210
    height=round(width*size[1]/size[0])
    sheet=Image.new('RGB',(width*n,(height+22)*len(locales)),'#e8e9ed')
    draw=ImageDraw.Draw(sheet)
    for row,locale in enumerate(locales):
        y=row*(height+22)
        draw.text((8,y+5),locale,fill='black')
        for i in range(n):
            file=out/platform/locale/('feature.png' if n==1 else f'shot-{i+1}.png')
            with Image.open(file) as image: sheet.paste(image.convert('RGB').resize((width,height)),(i*width,y+22))
    sheet.save(out/(platform+'-complete-review.jpg'),quality=92)
    if n==5:
        panorama=Image.new('RGB',(1350,round(270*size[1]/size[0])),'#e8e9ed')
        for i in range(5):
            with Image.open(out/platform/'tr'/f'shot-{i+1}.png') as image:
                panorama.paste(image.convert('RGB').resize((270,panorama.height)),(i*270,0))
        panorama.save(out/(platform+'-tr-panorama.png'))
    doc=pdfium.PdfDocument(out/'pdf-parts'/platform/'tr.pdf')
    images=[page.render(scale=.24).to_pil().convert('RGB') for page in doc]
    proof=Image.new('RGB',(sum(im.width for im in images),max(im.height for im in images)),'#e8e9ed')
    x=0
    for image in images:proof.paste(image,(x,0));x+=image.width
    proof.save(out/(platform+'-pdf-proof.png'))
validation=json.loads((out/'validation.json').read_text())
issues=[issue for platform in validation['formats'] for issue in platform['issues']]
if issues:raise ValueError(f'Layout/image issues: {issues}')
(out/'asset-validation.json').write_text(json.dumps({'pngCounts':counts,'total':sum(counts.values()),'dimensionErrors':0,'layoutOrImageErrors':0,'originalScreenshotLanguage':'en','marketingLocales':55},indent=2))
print(json.dumps({'pngCounts':counts,'total':sum(counts.values()),'layoutOrImageErrors':0}))
