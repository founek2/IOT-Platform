// prod: a release tag (v2.18.0) pushed from develop
// dev:  the develop branch
// anything else (feature branches, PRs): build + test only
def releaseChannel() {
    if (env.TAG_NAME ==~ /v\d+\..*/) return 'prod'
    if (env.BRANCH_NAME == 'develop') return 'dev'
    return ''
}

pipeline {
    agent { label 'docker-node' }

    options {
        disableConcurrentBuilds()
    }

    environment {
        CHANNEL = releaseChannel()
    }

    stages {
        stage('Install dependencies') {
            steps {
                sh 'yarn install --immutable'
            }
        }

        stage('Build') {
            steps {
                sh 'yarn clean:all'
                sh 'yarn build:all'
                sh 'yarn workspace integration build'
                sh 'ci/jenkins/bundle-zip.sh'
                sh 'ci/jenkins/bundle-integration.sh'
            }
            post {
                success {
                    archiveArtifacts artifacts: 'assets.zip, integration.tar.gz', fingerprint: true
                }
            }
        }

        stage('Test') {
            steps {
                sh 'yarn workspace integration test'
            }
        }

        stage('Release') {
            when { expression { env.CHANNEL in ['prod', 'dev'] } }
            environment {
                USER_CREDENTIALS = credentials('Jenkins-iot')
            }
            steps {
                sh 'ci/jenkins/release.sh "$CHANNEL"'
            }
        }

        stage('Build images') {
            when { expression { env.CHANNEL in ['prod', 'dev'] } }
            steps {
                sh 'ci/jenkins/docker-publish.sh "$CHANNEL"'
                sh 'ci/jenkins/docker-publish-integration.sh "$CHANNEL"'
            }
        }

        stage('Deploy') {
            when { expression { env.CHANNEL in ['prod', 'dev'] } }
            environment {
                TRIGGER_API_KEY = credentials('docker-compose-trigger-api-key')
                TRIGGER_API_KEY_FREE = credentials('docker-compose-trigger-api-key-free')
            }
            steps {
                sh 'ci/jenkins/deploy.sh "$CHANNEL"'
            }
        }
    }
}
