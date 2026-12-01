import os
import zipfile
import json

base_dir = "/tmp/oirkhon-ajil-mongolia"
os.makedirs(base_dir, exist_ok=True)

files = {}

# 1. README.md
#files["README.md"] = """# Ойрхон Ажил (Oirkhon Ajil) — Mongolia Small Jobs Platform

Safety-first, mobile-first PWA connecting verified Mongolian clients and workers across all 9 Ulaanbaatar districts and 21 aimags.

## Folder Structure
```text
oirkhon-ajil-mongolia/
├── package.json                        # Dependencies & run scripts
├── vite.config.js                      # Vite dev server config
├── index.html                          # App entry HTML (Noto Sans Cyrillic + Tailwind)
├── .env.example                        # Environment variables template
├── database/
│   └── schema.sql                      # PostgreSQL tables + UB 9 districts, 21 aimags, +10% & 1% rules
├── backend/
│   ├── server.js                       # Express API + 15s background safety check-in worker
│   ├── safetyEngine.js                 # Adaptive timers & 5-stage emergency escalation engine
│   └── mongoliaBackendAdapters.js      # CallPro/MessagePro SMS & voice adapters + privacy guards
├── frontend/
│   ├── public/
│   │   ├── manifest.json               # PWA install manifest
│   │   └── sw.js                       # Privacy-safe offline Service Worker
│   └── src/
│       ├── main.jsx                    # React entry point
│       ├── index.css                   # Base typography & Mongolian Cyrillic font rules
│       ├── OirkhonAjilPrototype.jsx    # Full interactive UI (Client, Worker, Active Job, Admin)
│       └── translations.js             # Standalone Mongolian Cyrillic (Ө/Ү) & English dictionary
└── docs/
    └── pilot_test_and_launch_plan.md   # 12-scenario test plan & Bayanzurkh District pilot checklist*/