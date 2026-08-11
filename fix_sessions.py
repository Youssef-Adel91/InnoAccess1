import re

files = [
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\company\jobs\new\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\company\jobs\[id]\applicants\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\company\jobs\[id]\edit\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\company\jobs\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\trainer\courses\[id]\manage\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\(protected)\trainer\courses\page.tsx',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\[locale]\jobs\[id]\page.tsx'
]

for file in files:
    with open(file, 'r', encoding='utf-8') as f:
        content = f.read()

    # Replace session && with isSignedIn &&
    content = content.replace('session &&', 'isSignedIn &&')
    # Replace [status, session,  with [isLoaded, isSignedIn, 
    content = content.replace('[status, session, ', '[isLoaded, isSignedIn, ')
    content = content.replace('[status, session]', '[isLoaded, isSignedIn]')
    # Replace session in trainer/courses/[id]/manage/page.tsx useEffect dependency array
    content = content.replace('[session, courseId]', '[isSignedIn, courseId]')
    # Replace session.user.name with user?.fullName || user?.firstName
    content = content.replace('session.user.name', 'user?.fullName || user?.firstName')
    # Replace [params.id, session] with [params.id, isSignedIn]
    content = content.replace('[params.id, session]', '[params.id, isSignedIn]')
    
    with open(file, 'w', encoding='utf-8') as f:
        f.write(content)
print('Fixed all dangling session references.')
