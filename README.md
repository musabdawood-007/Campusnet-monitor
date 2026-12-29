# CampusNet Monitor

### Campus Network Quality Monitoring and Diagnosis System

![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-WebSocket-010101?logo=socket.io&logoColor=white)
![Turso](https://img.shields.io/badge/Database-Turso%20(libSQL)-4FF8D2)
![Course](https://img.shields.io/badge/CSC--203L-Computer%20Networks%20Lab-blue)

CampusNet Monitor measures the network quality users actually experience on campus Wi-Fi. A user selects a location, runs one browser-based test, and the system measures **latency, jitter, packet loss, download speed and upload speed**. Results are stored in Turso, mapped to the client's subnet, diagnosed automatically, and pushed live to every open dashboard.

> Built for the Computer Networks Lab (CSC-203L), Institute of Data Science, University of Engineering and Technology, Lahore.

## Features

- Browser-based network test — no installation for users
- Latency (RTT), jitter and packet-loss measurement using 20 WebSocket pings
- Download and upload throughput measurement in Mbps
- Live dashboard with green / yellow / red status for each campus location
- Rule-based diagnosis explaining the likely cause of poor quality
- Client IP to /24 subnet and VLAN mapping
- Busy-hour prediction using linear regression
- Anomaly detection using mean + 2 standard deviations
- Charts for latency and throughput over time
- Input validation and API rate limiting
- Turso cloud database with automatic local SQLite fallback for demos

## How It Works

```text
Browser (test page + dashboard)
        |
        |  HTTPS REST API + WebSocket (Socket.IO)
        v
Node.js / Express Server
        |
        +-- Latency, jitter and packet-loss test
        +-- Download and upload throughput test
        +-- IP to subnet mapping
        +-- Diagnosis, prediction and anomaly detection
        |
        v
Turso Database (libSQL)
```

1. The user selects a campus location and starts the test.
2. The browser sends 20 WebSocket ping messages and records round-trip times.
3. Timed download and upload payloads measure throughput.
4. The server validates the result, maps the client IP to a subnet, calculates a quality score and generates a diagnosis.
5. The result is saved in Turso and broadcast live to all dashboards.

## Computer Networks Concepts

| Layer | Concepts Demonstrated | Implementation |
|---|---|---|
| Application | Client-server model, HTTP/HTTPS, REST API | Express routes in `server.js` |
| Transport | TCP, WebSocket, RTT, jitter, packet loss, throughput | Socket.IO ping test and timed payloads |
| Network | IP addressing, subnetting, VLANs | Client IP mapped to a `/24` subnet |
| Analysis | Layered troubleshooting, regression, outlier detection | Diagnosis rules, busy-hour prediction, anomaly alerts |
| Security | Validation, rate limiting, packet verification | API protection and Wireshark-ready traffic |

## Tech Stack

- **Backend:** Node.js, Express
- **Real-time communication:** Socket.IO (WebSocket)
- **Database:** Turso (libSQL), with local SQLite fallback
- **Frontend:** HTML, CSS, JavaScript
- **Charts:** Chart.js
- **Verification:** Wireshark

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure Turso

Copy `.env.example` to `.env` and add your database credentials:

```env
PORT=3000
TURSO_URL=libsql://your-database.turso.io
TURSO_AUTH_TOKEN=your_token_here
```

> Never commit `.env` or share your Turso token publicly. The `.env` file is already included in `.gitignore`.

If Turso variables are not provided, the project automatically uses a local `campusnet.db` file so the demo still works.

### 3. Run the server

```bash
npm start
```

Open:

```text
http://localhost:3000
```

## Campus Demo

1. Run the server on a laptop connected to campus Wi-Fi.
2. Find the laptop IP address using `ipconfig` on Windows.
3. Open `http://<laptop-IP>:3000` on a phone connected to the same network.
4. Run tests from different campus locations.
5. Watch the dashboard update live.
6. Capture traffic in Wireshark using the filter `tcp.port == 3000` to verify HTTP and WebSocket packets.

## API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Server and database status |
| GET | `/api/locations` | Campus location list |
| GET | `/api/results` | Results, dashboard analysis, prediction and anomalies |
| POST | `/api/results` | Save a completed network test |
| GET | `/api/download?mb=5` | Download throughput test payload |
| POST | `/api/upload` | Upload throughput test endpoint |
| GET | `/api/ping` | Basic HTTP ping check |

## Project Structure

```text
campusnet-monitor/
|-- public/
|   `-- index.html      Test page and live dashboard
|-- server.js           Express server, Socket.IO, API, diagnosis and ML
|-- package.json
|-- .env.example        Environment variable template
|-- .gitignore
`-- README.md
```

## Team

| Member | Roll Number | Role |
|---|---|---|
| Musab Dawood | 2025-APC-65 | Lead Architect and Backend Developer |
| Umar Husnain | 2025-APC-56 | Measurement Developer |
| Atteq ur Rahman | 2025-APC-61 | Network and Documentation Lead |
| M. Hassan | 2025-APC-102 | Dashboard and ML Developer |

**Supervisor:** Manal Iftikhar  
**Course:** Computer Networks Lab (CSC-203L)  
**Institute:** Institute of Data Science (IDS), UET Lahore

## Future Improvements

- DNS lookup timing
- Per-access-point signal-strength reporting
- Admin login and role-based access
- Email alerts for repeated red-status locations
- Historical weekly and monthly reports
- Deployment behind HTTPS with a reverse proxy

## Live Demo

**https://campusnet-monitor.vercel.app**

## Proposal Completion Status

| Proposal objective | Status |
|---|---|
| Browser test page (latency, jitter, packet loss, download, upload) | Done |
| REST API over HTTPS | Done |
| Database tagged by location, time and subnet | Done (Turso) |
| Live dashboard with green/yellow/red location status | Done |
| Rule-based layered diagnosis | Done |
| Simple ML: busy-hour regression + anomaly detection | Done |
| Input validation | Done |
| WebSocket live channel | Done in local version (Socket.IO); live Vercel version uses polling because Vercel does not support WebSockets |
| Rate limiting | Done in local server |
| Wireshark verification | To be captured during campus demo |
