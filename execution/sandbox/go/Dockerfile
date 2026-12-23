FROM golang:1.26-alpine
# Sandboxes start fresh every time, so compile the standard library once here.
ENV GOCACHE=/go-cache GOTOOLCHAIN=local CGO_ENABLED=0 GOFLAGS=-buildvcs=false
RUN go build std
