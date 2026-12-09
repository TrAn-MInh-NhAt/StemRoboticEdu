FROM node:20-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Cài Python 3, venv, trình biên dịch g++ (cho Sandbox C++/Arduino) và công cụ build
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-venv \
    python3-pip \
    g++ \
    make \
    unixodbc-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 1. Cài đặt phụ thuộc Node.js cho Web Server
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund

# 2. Cài đặt phụ thuộc Python cho Judge Engine
COPY judge_engine/requirements.txt ./judge_engine/
RUN python3 -m venv /app/judge_engine/venv \
    && /app/judge_engine/venv/bin/pip install --no-cache-dir -r /app/judge_engine/requirements.txt

# 3. Sao chép mã nguồn dự án
COPY . .

# Đảm bảo thư mục uploads tồn tại (code, exam, ảnh đại diện, ảnh thẻ học sinh)
RUN mkdir -p /app/server/uploads/submissions /app/server/uploads/exams /app/public/uploads/avatars /app/public/uploads/cards

EXPOSE 80 443 5000

# Khởi chạy đồng thời: seed dữ liệu + chuẩn hóa v4.1 (idempotent) + Judge Engine (:5000) + Web Server (:80/:443)
CMD ["/bin/sh", "-c", "node /app/server/seed_full_curriculum.js || true; node /app/server/seed_team_data.js || true; node /app/server/scripts/migrate_v41_requirements.js || true; (cd /app/judge_engine && /app/judge_engine/venv/bin/uvicorn main:app --host 0.0.0.0 --port 5000) & exec node /app/server/server.js"]
