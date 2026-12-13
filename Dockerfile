FROM node:26-alpine3.23

RUN apk add --no-cache openssh-keygen yarn openssl bash unzip && mkdir /keys

RUN mkdir -p /var/www/platform
WORKDIR  /var/www/platform
COPY ./ci  ./ci
# assets.zip comes from ci/jenkins/bundle-zip.sh (or a GitHub release)
COPY Dockerfile assets.zip ./
RUN yarn global add --silent --cache-folder /tmp/.junk pm2 && rm -rf /tmp/.junk

# Unzip and install dependencies
RUN ./ci/jenkins/docker-build.sh

COPY ./ci/jenkins/docker-entrypoint.sh ./ci/jenkins/generate-jwt-certs.sh .

CMD [ "./docker-entrypoint.sh" ]