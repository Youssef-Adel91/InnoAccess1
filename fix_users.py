import re

files = [
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\resume\[id]\edit\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\resume\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\courses\[id]\checkout\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\courses\[id]\watch\page.tsx'
]

for file in files:
    with open(file, 'r', encoding='utf-8') as f:
        content = f.read()

    # Replace const { isLoaded, isSignedIn } = useUser(); with const { user, isLoaded, isSignedIn } = useUser();
    content = content.replace('const { isLoaded, isSignedIn } = useUser();', 'const { user, isLoaded, isSignedIn } = useUser();')
    content = content.replace('const { isSignedIn, isLoaded } = useUser();', 'const { user, isSignedIn, isLoaded } = useUser();')
    
    with open(file, 'w', encoding='utf-8') as f:
        f.write(content)
print('Fixed other undeclared user variables.')
