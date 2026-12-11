from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os
out=Path(os.environ['CAMPAIGN_OUTPUT']) if os.environ.get('CAMPAIGN_OUTPUT') else Path(__file__).parent/'output'/'complete'
note='Open Password connected store campaign\n55 localized marketing-copy variants. Original website app screenshots remain English.\nHeadline translations have not received native-speaker review.\nGoogle Play: 1080x1920 PNGs and 1024x500 feature graphics.\nApp Store: 1320x2868 PNGs.\nNo store publication has been performed.\n'
for platform in ['google-play','app-store']:
    target=out/f'open-password-{platform}-55-locales.zip'
    files=list((out/platform).glob('*/*.png'))
    if len(files)!=275:raise ValueError('Expected 275 screenshots')
    if platform=='google-play':files+=list((out/'play-feature').glob('*/*.png'))
    with ZipFile(target,'w',ZIP_DEFLATED,compresslevel=4) as archive:
        for file in files:archive.write(file,file.relative_to(out).as_posix())
        archive.write(out/'localizations.json','localizations.json')
        archive.writestr('README.txt',note)
    print(f'{target.name}: {len(files)} PNGs, {target.stat().st_size} bytes',flush=True)
