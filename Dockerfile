FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSL --retry 3 https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/4979e04f5dcaccb36057e059bbaed8a2f5288315 | tar xz --strip-components=1 && \
    cmake -B out -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF && \
    cmake --build out --target whisper-cli -j2
RUN curl -fLsS --retry 3 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin?download=true' -o /build/tiny.bin && \
    echo 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb  /build/tiny.bin' | sha256sum -c -
FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY --from=build /build/out/bin/whisper-cli /usr/local/bin/whisper-cli
COPY --from=build /build/tiny.bin /opt/cue/ggml-small-q5_1.bin
WORKDIR /app
COPY server.py .
COPY docs ./docs
USER 65534:65534
EXPOSE 3000
CMD ["python","-u","server.py"]

