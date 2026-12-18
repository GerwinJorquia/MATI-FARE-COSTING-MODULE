// CONTROLLER: the only layer that connects Model functions and Views.
import * as model from './model.js';
import fareCalculatorView, { MATI_LOCATIONS } from './views/FareCalculatorView.js';
import transactionView from './views/TransactionView.js';
import summaryView from './views/SummaryView.js';
import authView from './views/AuthView.js';
import adminView from './views/AdminView.js';
import commuterTripView from './views/CommuterTripView.js';
import operatorTripRequestView from './views/OperatorTripRequestView.js';
import fareScheduleView from './views/FareScheduleView.js';

let activeTripRequest = null;
let lastFareInputs = null;
let operatorRequests = [];
const formatToday = function () {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

const renderAll = function () {
  transactionView.render(model.state.transactions);
  summaryView.render(model.getSummary());
};

const controlCalculateFare = function (input) {
  try {
    if (!activeTripRequest) {
      throw new Error('Claim a commuter trip request before calculating its fare.');
    }
    if (input.from !== activeTripRequest.origin || input.to !== activeTripRequest.destination) {
      throw new Error('The fare calculation route must match the commuter request.');
    }
    const result = model.calculateFare({ ...input, locations: MATI_LOCATIONS });
    lastFareInputs = {
      passengerCount: result.passengerCount,
      fuelPrice: result.fuelPrice,
      roadFactor: result.roadFactor
    };
    fareCalculatorView.showResult(result);
  } catch (error) {
    fareCalculatorView.showError(error.message);
  }
};

const refreshCommuterTripRequests = async function () {
  if (!model.state.user || model.state.user.role !== 'Commuter') return;
  try {
    commuterTripView.render(await model.getCommuterTripRequests());
  } catch (error) {
    commuterTripView.showError(error.message);
  }
};

const controlSubmitCommuterRequest = async function (route) {
  try {
    if (!route.from || !route.to) throw new Error('Choose an origin and destination.');
    if (route.from === route.to) throw new Error('Choose two different locations.');
    await model.createCommuterTripRequest(route);
    commuterTripView.showMessage('Your trip request was sent to approved PUV Operators.', 'success');
    await refreshCommuterTripRequests();
  } catch (error) {
    commuterTripView.showMessage(error.message);
  }
};

const refreshOperatorTripRequests = async function () {
  if (!model.state.user || model.state.user.role !== 'PUV Operator') return;
  try {
    operatorRequests = await model.getOperatorTripRequests();
    operatorTripRequestView.render(operatorRequests);
  } catch (error) {
    operatorTripRequestView.showError(error.message);
  }
};

const selectTripRequest = function (request) {
  activeTripRequest = request;
  lastFareInputs = null;
  fareCalculatorView.setRequest(request);
  document.querySelector('#fare-calculator-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

const controlClaimTripRequest = async function (id) {
  try {
    const request = await model.claimTripRequest(id);
    selectTripRequest(request);
    await refreshOperatorTripRequests();
  } catch (error) {
    operatorTripRequestView.showError(error.message);
  }
};

const controlContinueTripRequest = function (id) {
  const request = operatorRequests.find(item => item.id === id);
  if (request) selectTripRequest(request);
};

const controlCompleteTripRequest = async function () {
  if (!activeTripRequest || !lastFareInputs) return;
  try {
    await model.completeTripRequest(activeTripRequest.id, lastFareInputs);
    activeTripRequest = null;
    lastFareInputs = null;
    fareCalculatorView.setRequest(null);
    fareCalculatorView.showMessage('Fare receipt sent to the commuter and transaction recorded.', 'success');
    renderAll();
    await refreshOperatorTripRequests();
  } catch (error) {
    fareCalculatorView.showError(error.message);
  }
};

const validateTransaction = function (data) {
  if (!data.passengerName || !data.passengerName.trim()) {
    throw new Error('Please enter the passenger name.');
  }
  if (!['Regular', 'Student', 'Senior Citizen'].includes(data.passengerType)) {
    throw new Error('Please select a valid passenger type.');
  }
  const count = Number(data.passengerCount);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Passenger count must be a whole number greater than zero.');
  }
  const fare = Number(data.farePerPassenger);
  if (!Number.isFinite(fare) || fare <= 0) {
    throw new Error('Fare per passenger must be greater than zero.');
  }
  if (!data.date) throw new Error('Please select the transaction date.');
};

const controlSubmitTransaction = async function (data) {
  try {
    validateTransaction(data);
    const successMessage = data.id
      ? 'Transaction updated successfully.'
      : 'Transaction added successfully.';
    if (data.id) {
      await model.updateTransaction(data.id, data);
    } else {
      await model.addTransaction(data);
    }
    renderAll();
    transactionView.resetForm();
    transactionView.showMessage(successMessage, 'success');
  } catch (error) {
    transactionView.showMessage(error.message, 'error');
  }
};

const controlEditTransaction = function (id) {
  const transaction = model.state.transactions.find(item => item.id === id);
  if (transaction) transactionView.fillForm(transaction);
};

const controlDeleteTransaction = async function (id) {
  const confirmed = window.confirm('Delete this transaction? This action cannot be undone.');
  if (!confirmed) return;
  try {
    await model.deleteTransaction(id);
    renderAll();
  } catch (error) {
    transactionView.showMessage(error.message, 'error');
  }
};

const controlCancelEdit = function () {
  transactionView.resetForm();
};

const controlLogin = async function (credentials) {
  try {
    const user = await model.login(credentials);
    await enterApp(user);
  } catch (error) {
    authView.showMessage(error.message);
  }
};

const controlSetup = async function (credentials) {
  try {
    const user = await model.createFirstAccount(credentials);
    await enterApp(user);
  } catch (error) {
    authView.showMessage(error.message);
  }
};

const controlRegister = async function (credentials) {
  try {
    const result = await model.register(credentials);
    authView.resetForms();
    if (result.requiresApproval) {
      authView.showLogin(false, result.message, 'success');
      return;
    }
    await enterApp(result.user);
  } catch (error) {
    authView.showMessage(error.message);
  }
};

const controlShowRegister = function () {
  authView.resetForms();
  authView.showRegister();
};

const controlShowLogin = function () {
  authView.resetForms();
  authView.showLogin(false);
};

const refreshPendingOperators = async function () {
  if (!model.state.user || model.state.user.role !== 'Admin') return;
  try {
    adminView.render(await model.getPendingOperators());
  } catch (error) {
    adminView.showError(error.message);
  }
};

const refreshAdminReport = async function () {
  if (!model.state.user || model.state.user.role !== 'Admin') return;
  try {
    adminView.renderReport(await model.getAdminTransactionReport());
  } catch (error) {
    adminView.showReportError(error.message);
  }
};

const controlApproveOperator = async function (id) {
  try {
    await model.approveOperator(id);
    await refreshPendingOperators();
  } catch (error) {
    adminView.showError(error.message);
  }
};

const controlRejectOperator = async function (id) {
  try {
    await model.rejectOperator(id);
    await refreshPendingOperators();
  } catch (error) {
    adminView.showError(error.message);
  }
};

const enterApp = async function (user) {
  try {
    const migrationWarning = user.role === 'Admin' ? '' : await model.loadData();
    authView.showApp(user);
    authView.resetForms();
    renderAll();
    if (migrationWarning) transactionView.showMessage(migrationWarning, 'error');
    activeTripRequest = null;
    lastFareInputs = null;
    if (user.role === 'PUV Operator') {
      fareCalculatorView.setRequest(null);
      await refreshOperatorTripRequests();
    } else if (user.role === 'Commuter') {
      await refreshCommuterTripRequests();
    }
    await refreshPendingOperators();
    await refreshAdminReport();
    const dateInput = document.querySelector('#transaction-date');
    if (dateInput) dateInput.value = formatToday();
  } catch (error) {
    authView.showLogin(false);
    authView.showMessage(error.message);
    try {
      await model.logout();
    } catch (logoutError) {
      console.error('Unable to close the failed session:', logoutError);
    }
  }
};

const controlLogout = async function () {
  try {
    await model.logout();
    activeTripRequest = null;
    lastFareInputs = null;
    operatorRequests = [];
    authView.resetForms();
    authView.showLogin(false);
  } catch (error) {
    window.alert(error.message);
  }
};

const init = async function () {
  document.querySelector('#browser-mode-banner').hidden = !model.browserOnlyMode;
  fareCalculatorView.addHandlerCalculate(controlCalculateFare);
  transactionView.addHandlerSubmit(controlSubmitTransaction);
  transactionView.addHandlerEdit(controlEditTransaction);
  transactionView.addHandlerDelete(controlDeleteTransaction);
  transactionView.addHandlerCancel(controlCancelEdit);
  authView.addHandlerLogin(controlLogin);
  authView.addHandlerRegister(controlRegister);
  authView.addHandlerSetup(controlSetup);
  authView.addHandlerShowRegister(controlShowRegister);
  authView.addHandlerShowLogin(controlShowLogin);
  authView.addHandlerLogout(controlLogout);
  authView.addHandlerDashboardNavigation();
  adminView.addHandlerApprove(controlApproveOperator);
  adminView.addHandlerReject(controlRejectOperator);
  commuterTripView.renderLocations(MATI_LOCATIONS);
  commuterTripView.addHandlerSubmit(controlSubmitCommuterRequest);
  commuterTripView.addHandlerRefresh(refreshCommuterTripRequests);
  operatorTripRequestView.addHandlerClaim(controlClaimTripRequest);
  operatorTripRequestView.addHandlerContinue(controlContinueTripRequest);
  operatorTripRequestView.addHandlerRefresh(refreshOperatorTripRequests);
  fareCalculatorView.addHandlerCompleteRequest(controlCompleteTripRequest);
  fareScheduleView.render(null);
  commuterTripView.render([]);
  operatorTripRequestView.render([]);
  fareCalculatorView.render();

  window.setInterval(() => {
    if (document.hidden) return;
    if (model.state.user && model.state.user.role === 'Commuter') refreshCommuterTripRequests();
    if (model.state.user && model.state.user.role === 'PUV Operator') refreshOperatorTripRequests();
  }, 15000);

  try {
    const status = await model.getAuthStatus();
    if (status.user) {
      await enterApp(status.user);
    } else {
      authView.showLogin(status.setupRequired);
    }
  } catch (error) {
    authView.showLogin(false);
    authView.showMessage(`Unable to connect to the server: ${error.message}`);
  }
};

init();
