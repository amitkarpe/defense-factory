# AWS Emulator image (Goal 21, Issue #127). The AWS docs' Dockerfile, with one change: the package is copied from a file that
# `emulator.sh build` downloaded and checked (sha256 recorded in docs/discovery/aws-emulator.md), not fetched during the build.
# Telemetry is turned off at run time (--telemetry off, EMULATOR_TELEMETRY=off). No credentials go into the image.
FROM public.ecr.aws/amazonlinux/amazonlinux:2023-minimal
COPY aws-emulator.rpm /tmp/aws-emulator.rpm
RUN rpm -i /tmp/aws-emulator.rpm && rm /tmp/aws-emulator.rpm \
    && mkdir -p /home/emulator && chown 1000 /home/emulator
USER 1000
ENV HOME=/home/emulator EMULATOR_TELEMETRY=off
EXPOSE 9297
ENTRYPOINT ["aws-emulator", "-b", "0.0.0.0", "--telemetry", "off"]
