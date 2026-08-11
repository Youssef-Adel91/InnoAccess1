import os
import glob

# Find all files with /trainer/dashboard
search_dir = "e:/me/semester 5/innoAccess/project/InnoMVP/src"
files = []
for root, dirs, files_in_dir in os.walk(search_dir):
    for file in files_in_dir:
        if file.endswith('.tsx') or file.endswith('.ts'):
            files.append(os.path.join(root, file))

for file_path in files:
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        if "/trainer/dashboard" in content:
            new_content = content.replace("/trainer/dashboard", "/trainer/courses")
            with open(file_path, 'w', encoding='utf-8') as f:
                f.write(new_content)
            print(f"Updated {file_path}")
    except Exception as e:
        pass
