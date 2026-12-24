import React from 'react';
import {StyleSheet, Text, TextInput, TextInputProps, View} from 'react-native';
import {useAppTheme} from '../theme/useAppTheme';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export const FormField = ({label, error, style, ...rest}: FormFieldProps) => {
  const {palette} = useAppTheme();

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, {color: palette.textSecondary}]}>{label}</Text>
      <TextInput
        {...rest}
        placeholderTextColor={palette.textSecondary}
        style={[
          styles.input,
          {
            borderColor: error ? palette.danger : palette.border,
            backgroundColor: palette.input,
            color: palette.textPrimary,
          },
          style,
        ]}
      />
      {error ? <Text style={[styles.error, {color: palette.danger}]}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    marginBottom: 6,
    fontWeight: '600',
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  error: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
  },
});
