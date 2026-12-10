import { registrationMethod } from './index';

describe('registrationMethod', () => {
  it('RegistrationMethod_ProjectName_AddsNameWithoutDots', () => {
    expect(registrationMethod('Acme.Orders.Integrations')).toBe('AddAcmeOrdersIntegrations');
  });
});
