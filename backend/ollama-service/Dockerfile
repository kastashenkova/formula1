FROM ollama/ollama:latest

ENV OLLAMA_HOST=0.0.0.0:11434
ENV OLLAMA_KEEP_ALIVE=15m

RUN ollama serve & \
    sleep 5 && \
    ollama pull qwen2.5vl:7b && \
    pkill ollama

EXPOSE 11434