# For trying the server under a host's limits, or for hosts that run containers.
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt "uvicorn[standard]"
COPY fetch_models.py ./
RUN mkdir birdnet_files && python fetch_models.py

COPY . .
RUN useradd app
USER app
EXPOSE 8000
CMD ["python", "main.py"]
