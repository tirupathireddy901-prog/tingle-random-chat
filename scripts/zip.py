import zipfile, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, 'tingle-random-chat.zip')
skip = {'node_modules', '.git', '.wrangler', 'tingle-random-chat.zip'}
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in skip]
        for f in fs:
            if f in skip or f == '.env': continue
            p = os.path.join(d, f); z.write(p, os.path.join('tingle', os.path.relpath(p, root)))
print(out)
