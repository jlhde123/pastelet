set windows-shell := ["powershell.exe", "-NoProfile", "-Command"]
set shell := ["sh", "-cu"]

default:
    @just --list
boot:
    pnpm exec tsc --version
verify:
    pnpm run verify
build:
    pnpm build
garden:
    node -e "const fs=require('node:fs'),path=require('node:path');for(const f of fs.readdirSync('docs',{recursive:true})){const p=path.join('docs',f);if(fs.statSync(p).isFile())console.log(p);}"
