# Job Application Tracker (Full Stack)

A full-stack web application to track job applications, built using **Node.js, Express, and MongoDB Atlas**, with a simple frontend dashboard.

---

## 🚀 Features

- Add job applications (company & role)
- View all applications
- Update application status
- Delete applications
- RESTful API architecture
- Cloud database using MongoDB Atlas

---

## 🛠 Tech Stack

### Backend
- Node.js
- Express.js
- MongoDB Atlas
- Mongoose
- dotenv

### Frontend
- HTML
- JavaScript (Fetch API)

### Tools
- Git & GitHub

---

## 📁 Project Structure

```text
job-application-tracker/
│
├── client/
│   ├── index.html
│   └── app.js
│
├── server/
│   ├── models/
│   │   └── Application.js
│   ├── routes/
│   │   └── applications.js
│   ├── server.js
│   └── package.json
│
├── .gitignore
└── README.md

⚙️ How to Run Locally

1. Clone the repository
git clone https://github.com/ARYANSINGHR4T2/job-application-tracker.git
cd job-application-tracker
2. Install backend dependencies
cd server
npm install
3. Create environment file
MONGO_URI=your_mongodb_atlas_connection_string
4. Run the backend server
node server.js
The server runs on:
http://localhost:5000
5. Open the frontend
client/index.html

📄 License

This project is created for learning and portfolio purposes.
