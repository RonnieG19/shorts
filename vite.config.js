# YouTube Shorts AI Analyser — Deployment Guide

This app fetches your YouTube Shorts stats via the YouTube Data API, then uses
Google's Gemini AI (free tier) to analyse patterns and suggest your next
content ideas.

It needs to be deployed as a real website (not run inside Claude.ai) because
browser sandboxes block calls to external APIs like YouTube's. Vercel's free
tier is the easiest way to do this — no cost, no server management.

---

## What you'll need (all free, no card required)

- A **GitHub** account → https://github.com/signup
- A **Vercel** account → https://vercel.com/signup (sign in with GitHub, takes 30 seconds)
- A **YouTube Data API key** → from Google Cloud Console (instructions are built into the app itself, Step 1)
- A **Gemini API key** → from https://aistudio.google.com/app/apikey (free, no billing setup needed for the free tier)

---

## Step 1 — Put this code on GitHub

1. Go to https://github.com/new
2. Name the repository something like `shorts-analyser`
3. Leave it Public or Private (either works), click **Create repository**
4. On the next page, click **uploading an existing file**
5. Drag in *all* the files and folders from this project (keep the folder structure: `api/`, `src/`, `index.html`, `package.json`, `vite.config.js`, `.gitignore`)
6. Click **Commit changes**

---

## Step 2 — Deploy to Vercel

1. Go to https://vercel.com/new
2. Click **Import** next to the `shorts-analyser` repo you just created
3. Vercel will auto-detect it as a Vite project — leave all settings as default
4. **Before clicking Deploy**, expand **Environment Variables** and add:
   - Name: `GEMINI_API_KEY`
   - Value: *(paste your Gemini API key here)*
5. Click **Deploy**
6. Wait ~60 seconds. You'll get a live URL like `shorts-analyser.vercel.app`

That's it — your app is now live on the internet, fully functional, with no
sandbox restrictions and no cost. The YouTube fetch will work, and the AI
analysis runs through your secure backend function using Gemini's free tier.

---

## Step 3 — Use it

1. Open your new `.vercel.app` URL
2. Follow the in-app instructions to get your free YouTube Data API key and Channel ID
3. Paste them in, fetch your Shorts, and run the analysis

---

## How the security works

- Your **YouTube API key** is used directly in the browser — this is fine and
  normal for YouTube's API, since it only allows read-only public data and has
  daily quotas you control.
- Your **Gemini API key** is stored as a Vercel environment variable and only
  ever touched by the `/api/analyse.js` serverless function, which runs on
  Vercel's servers. It is never sent to or visible in the browser.

---

## Costs

- **Vercel free tier**: plenty for personal use, no credit card required
- **YouTube Data API**: free, 10,000 units/day (analysing 50 videos costs
  roughly 50–150 units)
- **Gemini API free tier**: free, no credit card required. As of writing,
  Gemini 2.0 Flash's free tier allows a generous number of requests per day —
  more than enough for personal use. (Google does occasionally adjust free
  tier limits, so check https://ai.google.dev/pricing if you ever hit a cap.)

---

## Updating the app later

Any time you want to change something, edit the files in your GitHub repo
(or push changes via git) — Vercel automatically redeploys on every commit.
