import os
import re

search_dir = "e:/me/semester 5/innoAccess/project/InnoMVP/src/app"

for root, _, files in os.walk(search_dir):
    for file in files:
        if file.endswith('.tsx') or file.endswith('.ts'):
            file_path = os.path.join(root, file)
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    content = f.read()

                if "useUser" in content and ("session" in content or "status" in content):
                    # Replace session.user.role or similar
                    content = content.replace("session.user.role", "(user?.publicMetadata?.role as string)")
                    content = content.replace("session?.user?.role", "(user?.publicMetadata?.role as string)")
                    content = content.replace("session.user.id", "user?.id")
                    
                    # Fix [session, status, ...]
                    content = content.replace("[session, status, router]", "[isLoaded, isSignedIn, router, user]")
                    content = content.replace("[session, router]", "[isLoaded, isSignedIn, router, user]")
                    content = content.replace("[session]", "[isLoaded, isSignedIn, user]")
                    content = content.replace("!session", "!isSignedIn")
                    content = content.replace("session?", "isSignedIn?")
                    
                    # Also replace status === 'loading' just in case
                    content = content.replace("status === 'loading'", "!isLoaded")
                    
                    with open(file_path, 'w', encoding='utf-8') as f:
                        f.write(content)
            except Exception as e:
                pass
