FROM node:26-alpine3.23

RUN apk add --no-cache openssh-keygen yarn openssl bash unzip && mkdir /keys

RUN mkdir -p /var/www/platform
WORKDIR  /var/www/platform
RUN yarn global add --silent --cache-folder /tmp/.junk pm2 && rm -rf /tmp/.junk

# assets.zip comes from ci/jenkins/bundle-zip.sh (or a GitHub release)
COPY Dockerfile assets.zip docker/build.sh ./

# Unzip and install dependencies
RUN ./build.sh

COPY docker/entrypoint.sh docker/generate-jwt-certs.sh ./

CMD [ "./entrypoint.sh" ]
