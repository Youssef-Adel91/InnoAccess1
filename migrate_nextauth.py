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

                if "next-auth/react" in content and "useSession" in content:
                    # 1. Replace import
                    new_content = content.replace("import { useSession } from 'next-auth/react';", "import { useUser } from '@clerk/nextjs';")
                    new_content = new_content.replace("import { useSession, signOut } from 'next-auth/react';", "import { useUser, useClerk } from '@clerk/nextjs';")

                    # 2. Replace hook
                    new_content = new_content.replace("const { data: session, status } = useSession();", "const { user, isLoaded, isSignedIn } = useUser();")
                    new_content = new_content.replace("const { data: session } = useSession();", "const { user, isLoaded, isSignedIn } = useUser();")
                    new_content = new_content.replace("const { status } = useSession();", "const { isLoaded, isSignedIn } = useUser();")
                    new_content = new_content.replace("const { status }  = useSession();", "const { isLoaded, isSignedIn } = useUser();")

                    # 3. Replace auth guards
                    new_content = new_content.replace("status === 'loading'", "!isLoaded")
                    new_content = new_content.replace("status === 'unauthenticated'", "(isLoaded && !isSignedIn)")
                    new_content = new_content.replace("status !== 'authenticated'", "(isLoaded && !isSignedIn)")
                    
                    new_content = new_content.replace("session?.user?.role", "(user?.publicMetadata?.role as string)")
                    new_content = new_content.replace("session?.user.role", "(user?.publicMetadata?.role as string)")
                    new_content = new_content.replace("!session", "!isSignedIn")
                    new_content = new_content.replace("session.user.id", "user?.id")
                    new_content = new_content.replace("session?.user?.id", "user?.id")

                    with open(file_path, 'w', encoding='utf-8') as f:
                        f.write(new_content)
                    print(f"Migrated {file_path}")
            except Exception as e:
                print(f"Error on {file_path}: {e}")
