# MedNet Ops
### Smart Hospital Management & Emergency Dispatch Platform

**A unified, real-time platform for hospital resource coordination, emergency management, and ambulance dispatch.**
# MedNet Ops

### Smart Hospital Management & Emergency Dispatch Platform

**A unified, real-time platform for hospital resource coordination, emergency management, and ambulance dispatch.**




\


\<p align="center">
&#x20; \<a href="YOUR_DEPLOYED_WEBSITE_URL">
&#x20;   \<img src="[https://img.shields.io/badge/Live%20Demo-Visit%20MedNet%20Ops-2563EB?style=for-the-badge](https://img.shields.io/badge/Live%20Demo-Visit%20MedNet%20Ops-2563EB?style=for-the-badge)" alt="Live Demo"/>
&#x20; \</a>
&#x20; \<a href="[https://github.com/Aryavardhan-singh/Hospital-management-system](https://github.com/Aryavardhan-singh/Hospital-management-system)">
&#x20;   \<img src="[https://img.shields.io/badge/GitHub-Source%20Code-181717?style=for-the-badge&logo=github](https://img.shields.io/badge/GitHub-Source%20Code-181717?style=for-the-badge\&logo=github)" alt="GitHub Repository"/>
&#x20; \</a>
\</p>

**Live Application:** [Visit MedNet Ops](YOUR_DEPLOYED_WEBSITE_URL)

**Source Code:** [View GitHub Repository](https://github.com/Aryavardhan-singh/Hospital-management-system)

---



[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-Build-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)

---

## Overview

MedNet Ops is a web-based hospital management and emergency dispatch coordination system designed to streamline communication between citizens, healthcare facilities, ambulance operators, and emergency management teams.

Traditional emergency coordination often involves fragmented communication, limited visibility into hospital resources, and delays in identifying suitable healthcare facilities. MedNet Ops addresses these challenges by bringing essential emergency workflows into a centralized digital platform.

The system provides role-specific interfaces for different stakeholders, enabling coordinated emergency requests, hospital resource monitoring, ambulance assignment, patient transportation tracking, and hospital pre-arrival preparation.

Rather than functioning as a conventional hospital management dashboard, MedNet Ops focuses on connecting multiple operational entities through a shared, real-time information system.

**Core principle:** Centralized visibility, coordinated operations, and informed emergency response.

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Solution](#solution)
- [Core Modules](#core-modules)
- [System Workflows](#system-workflows)
- [Technical Architecture](#technical-architecture)
- [Technology Stack](#technology-stack)
- [Database and Backend](#database-and-backend)
- [Application Routes](#application-routes)
- [Project Structure](#project-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Configuration](#environment-configuration)
- [Running the Application](#running-the-application)
- [Production Deployment](#production-deployment)
- [Security Considerations](#security-considerations)
- [Future Scope](#future-scope)
- [Disclaimer](#disclaimer)
- [Author](#author)

---

## Problem Statement

Emergency healthcare coordination involves several interconnected challenges:

1. **Fragmented information:** Hospital capacity and resource information may not be readily accessible across facilities.
2. **Delayed coordination:** Communication between citizens, ambulance operators, and hospitals can involve multiple disconnected channels.
3. **Resource visibility:** Identifying hospitals with suitable available resources can be difficult.
4. **Dispatch management:** Emergency transportation requires coordination between request locations, ambulance availability, and destination facilities.
5. **Hospital preparedness:** Receiving hospitals need relevant information before an ambulance arrives.

These challenges highlight the need for a centralized platform that improves information accessibility and operational coordination.

## Proposed Solution

MedNet Ops introduces a multi-role architecture that connects the emergency response lifecycle through a common application.

The platform integrates:

- Role-based application interfaces.
- Centralized hospital and resource information.
- Emergency request management.
- Ambulance dispatch workflows.
- Geospatial visualization and navigation.
- Real-time backend communication.
- Hospital emergency intake coordination.

Each stakeholder interacts with the platform through a dedicated portal while sharing relevant operational information through the backend.

---

## Core Modules

### 1. Citizen Emergency Portal

Provides a public-facing interface for initiating and tracking emergency assistance requests.

**Functional capabilities:**

- Emergency request creation.
- Browser-based geolocation and location selection.
- Emergency severity and condition information.
- Nearby hospital discovery.
- Ambulance assignment visibility.
- Live location and trip tracking.
- Emergency contact and assistance information.
- Map-based visualization of relevant locations.

### 2. Ambulance Driver Portal

Designed to support ambulance operators during emergency transportation workflows.

**Functional capabilities:**

- Driver authentication and profile access.
- Assigned emergency and pickup information.
- Patient location visualization.
- Navigation assistance.
- Patient contact information.
- Emergency and patient-condition updates.
- Trip status management.
- Historical trip information.

### 3. Hospital Emergency Portal

Provides hospital personnel with an interface for managing incoming emergency cases and monitoring operational resources.

**Functional capabilities:**

- Incoming ambulance and emergency request monitoring.
- Patient severity information.
- Estimated arrival information.
- Emergency admission acceptance or diversion workflows.
- Bed and ICU availability management.
- Hospital resource updates.
- Emergency activity history.

### 4. Command Center Dashboard

Provides a centralized operational overview of the participating hospital network.

**Functional capabilities:**

- Hospital directory and network overview.
- Bed and ICU availability monitoring.
- Ventilator and oxygen resource visibility.
- Ambulance fleet overview.
- Emergency activity monitoring.
- Interactive geographic visualization.
- Dispatch coordination.
- Hospital resource and reservation management.

---

## System Workflows

### Emergency Request and Dispatch Lifecycle

The platform is designed around the following coordinated workflow:

```text
             CITIZEN
                |
                v
       Submit Emergency Request
                |
                v
       Capture Location & Details
                |
                v
       Emergency Management System
                |
                v
       Identify Suitable Resources
                |
                v
       Ambulance Dispatch
                |
                v
       DRIVER PORTAL
                |
                v
       Patient Pickup & Transport
                |
                v
       Hospital Pre-Arrival Alert
                |
                v
       HOSPITAL EMERGENCY PORTAL
                |
                v
       Emergency Intake Coordination
```

### Hospital Resource Management

```text
       HOSPITAL RESOURCE DATA
                |
                v
        SUPABASE BACKEND
                |
                v
       CENTRAL COMMAND CENTER
                |
        +-------+-------+
        |       |       |
        v       v       v
       Beds    ICU   Equipment
        |       |       |
        +-------+-------+
                |
                v
       Resource Availability View
```

---

## Technical Architecture

MedNet Ops follows a modular frontend and backend architecture.

### Frontend Layer

The frontend is developed using React and TypeScript, with dedicated interfaces for citizens, ambulance drivers, hospitals, and command center operators.

### Backend and Data Layer

Supabase provides backend services, including authentication, PostgreSQL database access, and real-time communication.

### Geospatial Layer

Mapping and geographic services support location visualization, hospital discovery, and route representation.

### High-Level Architecture

```text
+------------------------------------------------------+
|                  PRESENTATION LAYER                  |
|                                                      |
|  +-----------+  +-----------+  +------------------+  |
|  |  Citizen  |  |  Driver   |  |    Hospital      |  |
|  |  Portal   |  |  Portal   |  |    Portal        |  |
|  +-----------+  +-----------+  +------------------+  |
|                                                      |
|              +-------------------+                   |
|              |  Command Center   |                   |
|              +-------------------+                   |
+--------------------------+---------------------------+
                           |
                           v
+------------------------------------------------------+
|                  APPLICATION LAYER                   |
|                                                      |
|       Authentication | Business Logic | State        |
|       Management     | Coordination   | Validation   |
+--------------------------+---------------------------+
                           |
                           v
+------------------------------------------------------+
|                     BACKEND LAYER                    |
|                                                      |
|                   SUPABASE                           |
|                                                      |
|      +-------------+  +-------------+                |
|      | PostgreSQL  |  | Realtime    |                |
|      +-------------+  +-------------+                |
|                                                      |
|                   Authentication                     |
+--------------------------+---------------------------+
                           |
                           v
+------------------------------------------------------+
|                 EXTERNAL SERVICES                    |
|                                                      |
|       OpenStreetMap | OSRM | Nominatim               |
|       Mapping       | Routing | Geocoding            |
+------------------------------------------------------+
```

---

## Technology Stack

| Category | Technology | Responsibility |
|---|---|---|
| Frontend | React 19 | Component-based user interface |
| Language | TypeScript | Static typing and maintainability |
| Build Tool | Vite | Development server and production builds |
| Styling | Tailwind CSS | Responsive interface styling |
| Backend | Supabase | Backend services and data access |
| Database | PostgreSQL | Structured relational data |
| Authentication | Supabase Auth | User authentication |
| Real-time | Supabase Realtime | Live data synchronization |
| Mapping | MapLibre GL JS | Interactive geographic visualization |
| Mapping | Leaflet | Map rendering |
| 3D Graphics | Three.js | Three-dimensional visualization |
| Routing | OSRM | Route calculation |
| Geographic Data | OpenStreetMap | Geographic information |
| Geocoding | Nominatim | Address and coordinate lookup |
| Localization | i18next | Multilingual interface |
| Testing | Vitest | Application testing |

---

## Database and Backend

The backend is built around Supabase and PostgreSQL.

The database layer is responsible for maintaining application data and supporting communication between the different operational portals.

### Backend Responsibilities

- User authentication and session management.
- Role-specific data access.
- Hospital and resource information.
- Emergency request records.
- Ambulance and driver information.
- Dispatch and transportation status.
- Real-time data synchronization.

### Data Integrity and Access Control

The system should use PostgreSQL constraints, appropriate relationships, authenticated access policies, and Supabase Row Level Security (RLS) to protect application data.

Sensitive records must only be accessible to authorized users.

---

## Application Routes

| Module | Route |
|---|---|
| Command Center | `/` |
| Citizen Emergency Portal | `/find-help` |
| Public Portal | `/public` |
| Ambulance Driver Portal | `/driver` |
| Hospital Emergency Portal | `/hospital` |

---

## Project Structure

The application follows a modular frontend organization.

```text
Hospital-management-system/
│
├── public/
│   └── Static assets
│
├── src/
│   ├── components/
│   │   └── Reusable UI components
│   │
│   ├── pages/
│   │   └── Application pages and portals
│   │
│   ├── hooks/
│   │   └── Reusable React hooks
│   │
│   ├── lib/
│   │   └── Backend and utility integrations
│   │
│   ├── services/
│   │   └── Application service logic
│   │
│   ├── types/
│   │   └── TypeScript definitions
│   │
│   └── App.tsx
│
├── .env.example
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

*Note: This is a representative structure. Refer to the repository for the exact directory organization.*

---

## Installation and Setup

### Prerequisites

Ensure the following tools are installed:

- Node.js (LTS version recommended)
- npm
- Git
- Supabase account and project

### 1. Clone the Repository

```bash
git clone https://github.com/Aryavardhan-singh/Hospital-management-system.git
```

### 2. Navigate to the Project Directory

```bash
cd Hospital-management-system
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env.local` file in the root directory.

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Replace the placeholder values with the appropriate public Supabase project credentials.

**Security note:** Never commit `.env.local`, service-role keys, database passwords, or other private credentials to GitHub.

### 5. Start the Development Server

```bash
npm run dev
```

Open the application at:

```text
http://localhost:5173
```

### 6. Generate a Production Build

```bash
npm run build
```

### 7. Run Tests and Linting

```bash
npm run test
npm run lint
```

---

## Production Deployment

The application can be deployed using modern frontend hosting platforms such as Vercel or Netlify.

### Deployment Workflow

1. Push the latest source code to GitHub.
2. Import the repository into the hosting provider.
3. Configure the Vite build environment.
4. Set the required environment variables.
5. Execute the production build.
6. Configure SPA route rewrites.
7. Verify authentication, database connectivity, and application routes.
8. Validate access policies and production configurations.

**Production build configuration:**

| Setting | Value |
|---|---|
| Framework | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Development Command | `npm run dev` |

---

## Security Considerations

As the platform concerns healthcare coordination, security and data integrity are important design requirements.

Key considerations include:

- Role-based access control.
- Supabase Row Level Security policies.
- Secure authentication and session handling.
- Input validation and error handling.
- Restricted access to sensitive information.
- Secure management of environment variables.
- Protection against unauthorized resource updates.
- Controlled access to emergency and patient records.

A production healthcare deployment would additionally require appropriate privacy, security, operational, and regulatory assessments.

---

## Future Scope

Potential areas for further development include:

- AI-assisted emergency prioritization.
- Intelligent ambulance allocation.
- Predictive hospital resource monitoring.
- Traffic-aware emergency route optimization.
- Advanced operational analytics.
- Expanded regional language support.
- Enhanced offline-first functionality.
- Integration with verified healthcare information systems.
- Advanced notification and communication infrastructure.

---

## Project Status

MedNet Ops is an evolving software engineering project focused on multi-role application development, healthcare resource coordination, real-time systems, and geospatial technology.

Its functionality and production readiness should be evaluated against the implemented features and verified deployment environment.

---

## Disclaimer

MedNet Ops is a technology prototype developed for demonstration and software engineering purposes. It is not an officially certified emergency dispatch system, and its information must not be used as a substitute for professional medical advice, verified hospital availability, or official emergency services.

---

## Author

**Aryavardhan Singh**

B.Tech — Computer Science and Engineering

- GitHub: [@Aryavardhan-singh](https://github.com/Aryavardhan-singh)
- Repository: [MedNet Ops](https://github.com/Aryavardhan-singh/Hospital-management-system)

---

<div align="center">

**MedNet Ops**

*Engineering Better Coordination for Emergency Healthcare.*

</div>
