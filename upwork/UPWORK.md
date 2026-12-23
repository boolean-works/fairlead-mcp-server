# Fairlead: Upwork portfolio entry

## Project title (≤70)
MCP Server for AI Assistants: Safe Booking Tools, Docs and Playground

## Your role (≤100)
Full-stack developer: MCP server design, tool safety, Next.js build, Radix UI, docs, testing

## Project description (≤600)
A remote MCP server that lets Claude, Cursor and other AI assistants use a booking system safely. Without a key it only reads: services, practitioners, free times. With a key it can book and cancel, but every change takes two steps: a proposal with a one-time code, then a confirm the person has agreed to. Each key gets a private sandbox, real keys are stored as hashes, and tool hints tell clients what writes. Docs are generated from the code, and a browser playground runs the official MCP SDK with every message on show.

## Skills (5)
1. Model Context Protocol
2. API Development
3. Artificial Intelligence
4. Next.js
5. TypeScript

## Shorter description (≤300)
An MCP server that puts a booking system in front of AI assistants with guard rails: read-only without a key, two-step bookings that wait for a yes, a private sandbox per key. Docs generated from the code and a browser playground built on the official MCP SDK.

## Links
- Live: https://fairlead-mcp-server.vercel.app
- Code: https://github.com/boolean-works/fairlead-mcp-server

## Images (1600×1200, upload in this order)
1. 01-cover.png: overview
2. 02-home.png: one endpoint any MCP client can connect to
3. 03-consent.png: nothing is booked until the person says yes
4. 04-wire-log.png: every JSON-RPC message on the wire
5. 05-docs.png: docs generated from the code
6. 06-tools.png: call any tool by hand
7. 07-mobile.png: the phone layouts

Note: Fairlead is a Boolean Works product. The clinic it books for, Thornbeck Physiotherapy, is fictional, and so are its staff and contact details.
