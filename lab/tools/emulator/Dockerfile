# AWS Emulator image (Goal 21, Issue #127). The AWS docs' Dockerfile, with one change: the package is copied from a file that
# `emulator.sh build` downloaded and checked (sha256 recorded in docs/discovery/aws-emulator.md), not fetched during the build.
# Telemetry is turned off at run time (--telemetry off, EMULATOR_TELEMETRY=off). No credentials go into the image.
# Base image pinned by digest (linux/arm64, amazonlinux:2023-minimal, pulled 12 Nov 2026). A new base is a reviewed bump of this line and of docs/discovery/aws-emulator.md.
FROM public.ecr.aws/amazonlinux/amazonlinux@sha256:61cf86a8168c2e0b8fc6b6badaac64968044c947718508d88fac06e61a596e6d
COPY aws-emulator.rpm /tmp/aws-emulator.rpm
RUN rpm -i /tmp/aws-emulator.rpm && rm /tmp/aws-emulator.rpm \
    && mkdir -p /home/emulator && chown 1000 /home/emulator
USER 1000
ENV HOME=/home/emulator EMULATOR_TELEMETRY=off
EXPOSE 9297
ENTRYPOINT ["aws-emulator", "-b", "0.0.0.0", "--telemetry", "off"]
