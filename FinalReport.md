## Project Summary
My app, Bom Voyage, is an app designed to help plan a trip to Korea. Users can collaborate with friends to search Korean blogs to figure out what locals do, add locations to and trip, and create an itinerary. 

## Demo Video
<img width="2880" height="1400" alt="5924917F-640C-4B04-9ACF-D85F8D846B43_1_102_o" src="https://github.com/user-attachments/assets/131f1d5e-645e-4c17-9486-5dd87d17b90d" />

## What I Learned
- Thoroughly research what you are allowed to do with the data provided from API keys, especially if your entire project is centered around that API key.
- How to have a prompt in a script be sent to a LLM.
- How to access and use google APIs.

## How My Project Integrates with AI
My project integrates AI through the Gemini API to generate itineraries from places users have saved to a trip. Before generating an itinerary, users can enter planning preferences. The application sends these preferences along with a predefined prompt, selected activities, visit durations, categories, and daily pace settings to Gemini. Gemini suggests which day to visit each place and the order of stops. The application validates the suggestion and calculates visit times before the user reviews and applies the itinerary. 

## How I used AI in my Project
Before I started building with AI, I wrote a specification outlining the application’s workflows, architecture, database design, and functional requirements. I then gave the specification to Codex for the implementation. Throughout development, I reviewed the application and provided additional prompts to refine features, fix issues, and adjust the design. 

## Why this Project is Interesting to Me
This project is interesting to me because when I served my mission, I received a lot of recommendations from teaching friends and members to visit certain cities. However, when I visit those cities, I don’t know what to do there. So, in preparation for my trip to Korea, I created this app so that I can plan my trip and create an itinerary for when I get there. 

## Failover Strategy
If Gemini fails, the application preserves the saved itinerary and displays an error. Unavailable Google routes use a labeled 20-minute travel estimate. These are application fallbacks; the project does not implement a separate backup server or database. 

## Scaling
No custom scaling was implemented because the app is intended for a small number of users. It relies on Vercel and Supabase for managed infrastructure. Performance under larger workloads has not been tested. 

## Performance
External API calls happen through explicit actions, such as generating an itinerary or checking travel times. Request limits and timeouts bound external work. Travel estimates remain in memory for the current view, allowing users to switch panels without repeating those requests. 

## Authentication
Supabase Auth manages email and password sign-in and sessions. Usernames help to identify users for trip invitations. 

## Concurrency
Shared-trip updates use database transactions, row locks, and revision or layout checks to prevent conflicting edits from silently overwriting each other. When a conflict occurs, the application asks the user to refresh. Collaboration supports multiple editors, but does not provide live simultaneous editing. 

