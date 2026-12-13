FROM node:26-alpine3.23

RUN apk add --no-cache openssh-keygen yarn openssl bash unzip && mkdir /keys

RUN mkdir -p /var/www/platform
WORKDIR  /var/www/platform
# assets.zip comes from ci/jenkins/bundle-zip.sh (or a GitHub release)
COPY Dockerfile assets.zip docker/install.sh ./

# Unzip and install dependencies
RUN ./install.sh

COPY docker/entrypoint.sh docker/generate-jwt-certs.sh ./

CMD [ "./entrypoint.sh" ]
