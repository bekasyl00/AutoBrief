FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py store.py wallet.py ./
RUN mkdir /data && chown nobody:nogroup /data
ENV PAYMENTS_DB_PATH=/data/payments.sqlite3
USER nobody
EXPOSE 8002
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8002", "--no-access-log"]
