import Clipboard from '@react-native-clipboard/clipboard';
import {ActionSheetIOS, Alert, Linking, Platform} from 'react-native';

export const FEEDBACK_EMAIL = 'hello+webnest@unitvilla.com';
export const FEEDBACK_SUBJECT = 'WebNest feedback';

const encode = encodeURIComponent;
const body = `\n\n\n—\nSent from WebNest on ${Platform.OS === 'ios' ? 'iPhone' : 'Android'} (${Platform.Version})`;

export const buildMailtoUrl = (): string =>
  `mailto:${FEEDBACK_EMAIL}?subject=${encode(FEEDBACK_SUBJECT)}&body=${encode(body)}`;

/** Email apps that can be opened straight into a new message on iPhone. */
const IOS_MAIL_APPS = [
  {label: 'Mail', url: () => buildMailtoUrl(), probe: 'mailto:'},
  {
    label: 'Gmail',
    url: () => `googlegmail://co?to=${encode(FEEDBACK_EMAIL)}&subject=${encode(FEEDBACK_SUBJECT)}&body=${encode(body)}`,
    probe: 'googlegmail://',
  },
  {
    label: 'Outlook',
    url: () => `ms-outlook://compose?to=${encode(FEEDBACK_EMAIL)}&subject=${encode(FEEDBACK_SUBJECT)}&body=${encode(body)}`,
    probe: 'ms-outlook://',
  },
  {
    label: 'Spark',
    url: () => `readdle-spark://compose?recipient=${encode(FEEDBACK_EMAIL)}&subject=${encode(FEEDBACK_SUBJECT)}&body=${encode(body)}`,
    probe: 'readdle-spark://',
  },
  {
    label: 'Yahoo Mail',
    url: () => `ymail://mail/compose?to=${encode(FEEDBACK_EMAIL)}&subject=${encode(FEEDBACK_SUBJECT)}&body=${encode(body)}`,
    probe: 'ymail://',
  },
];

const copyAddress = () => {
  Clipboard.setString(FEEDBACK_EMAIL);
  Alert.alert('Email address copied', `Paste ${FEEDBACK_EMAIL} into any email app. Subject: ${FEEDBACK_SUBJECT}.`);
};

const noMailApp = () =>
  Alert.alert('No email app found', `Send your feedback to ${FEEDBACK_EMAIL}.`, [
    {text: 'Copy address', onPress: copyAddress},
    {text: 'OK', style: 'cancel'},
  ]);

/** Opens a new feedback email, letting the person pick which email app to use. */
export const sendFeedback = async (): Promise<void> => {
  if (Platform.OS === 'android') {
    // Android shows its own chooser listing Gmail and every other email app
    // (unless the person has set a default one).
    try {
      await Linking.openURL(buildMailtoUrl());
    } catch {
      noMailApp();
    }
    return;
  }

  const installed: typeof IOS_MAIL_APPS = [];
  for (const app of IOS_MAIL_APPS) {
    try {
      if (await Linking.canOpenURL(app.probe)) {
        installed.push(app);
      }
    } catch {
      // Not installed.
    }
  }

  const options = [...installed.map(app => `Open ${app.label}`), 'Copy email address', 'Cancel'];
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: 'Send feedback',
      message: `To ${FEEDBACK_EMAIL}`,
      options,
      cancelButtonIndex: options.length - 1,
    },
    index => {
      if (index < installed.length) {
        Linking.openURL(installed[index].url()).catch(noMailApp);
      } else if (index === installed.length) {
        copyAddress();
      }
    },
  );
};
