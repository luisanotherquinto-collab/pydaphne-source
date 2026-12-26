p=open('page.html').read()
js='\n'.join(open(f).read() for f in('tables.js','assets.js','core.js','mp2tab.js','mpeg2.js','mp4.js','ahead.js','demo.js','app.js'))
open('simulador-actimates.html','w').write(p.replace('//__CODE__',lambda m:js) if False else p.split('//__CODE__')[0]+js+p.split('//__CODE__')[1])
