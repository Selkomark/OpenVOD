import { PubSub, Subscription } from '@google-cloud/pubsub';
import { ONE_AT_A_TIME } from '../../../worker-kit/src/queue';

// All services start together, so another one may create the same thing between our check and our create
const ignoreAlreadyExists = (err: any) => {
  if (err?.code !== 6) throw err; // 6 = ALREADY_EXISTS
};

export class PubSubClient {
  private pubsub: PubSub;
  private projectId: string;

  constructor(apiEndpoint: string, projectId: string) {
    this.projectId = projectId;
    this.pubsub = new PubSub({
      apiEndpoint,
      projectId,
    });
  }

  async ensureTopicAndSub(topicName: string, subName: string): Promise<Subscription> {
    const topic = this.pubsub.topic(topicName);
    const [topicExists] = await topic.exists();
    if (!topicExists) {
      console.log(`Topic '${topicName}' missing, creating it...`);
      await topic.create().catch(ignoreAlreadyExists);
    }

    const dlqTopicName = `${topicName}_dlq`;
    const dlqTopic = this.pubsub.topic(dlqTopicName);
    const [dlqExists] = await dlqTopic.exists();
    if (!dlqExists) {
      console.log(`DLQ Topic '${dlqTopicName}' missing, creating it...`);
      await dlqTopic.create().catch(ignoreAlreadyExists);
    }

    const fqDlqTopic = `projects/${this.projectId}/topics/${dlqTopicName}`;
    const subscription = this.pubsub.subscription(subName);
    const [subExists] = await subscription.exists();
    if (!subExists) {
      console.log(`Enforcing subscription '${subName}' onto '${topicName}'...`);
      await this.pubsub.createSubscription(topicName, subName, {
        deadLetterPolicy: {
          deadLetterTopic: fqDlqTopic,
          maxDeliveryAttempts: 5,
        }
      }).catch(ignoreAlreadyExists);
      console.log(`Subscription '${subName}' created successfully.`);
    } else {
      console.log(`Subscription '${subName}' already exists.`);
    }

    return this.pubsub.subscription(subName, ONE_AT_A_TIME);
  }

  getTopic(topicName: string) {
    return this.pubsub.topic(topicName);
  }
}
