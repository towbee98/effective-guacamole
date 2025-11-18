const { createHandler } = require('@app-core/server');

// Helper function to validate currency
function isValidCurrency(currency) {
  const validCurrencies = ['NGN', 'USD', 'GBP', 'GHS'];
  return validCurrencies.includes(currency.toUpperCase());
}

// Helper function to validate account ID format
function isValidAccountId(accountId) {
  // Account IDs can contain letters, numbers, hyphens (-), periods (.), and at symbols (@)
  const validCharsRegex = /^[a-zA-Z0-9@.-]+$/;
  return validCharsRegex.test(accountId);
}

// Helper function to validate date format (YYYY-MM-DD)
function isValidDateFormat(dateStr) {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(dateStr)) {
    return false;
  }

  // Additional validation to make sure it's a valid date
  const date = new Date(dateStr);
  const timestamp = date.getTime();

  // Invalid dates (like 2023-02-30) will have a different year/month/date than expected
  if (Number.isNaN(timestamp)) {
    return false;
  }

  // Parse the date components to verify
  const [year, month, day] = dateStr.split('-').map(Number);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

// Function to parse DEBIT instruction format: "DEBIT [amount] [currency] FROM ACCOUNT [account_id] FOR CREDIT TO ACCOUNT [account_id] [ON [date]]"
function parseDebitInstruction(instruction) {
  const parts = instruction.split(' ');
  if (parts.length < 8) {
    // Minimum: DEBIT amount currency FROM ACCOUNT id FOR CREDIT TO ACCOUNT id
    return {
      success: false,
      error: 'Malformed instruction: insufficient parts',
      code: 'SY03',
    };
  }

  // Extract DEBIT keyword
  let index = 0;
  if (parts[index].toUpperCase() !== 'DEBIT') {
    return {
      success: false,
      error: 'Expected DEBIT keyword',
      code: 'SY02',
    };
  }
  index++;

  // Extract amount
  const amountStr = parts[index++];
  let amount;
  try {
    amount = parseInt(amountStr, 10);
    if (Number.isNaN(amount) || amount <= 0) {
      return {
        success: false,
        error: 'Amount must be a positive integer',
        code: 'AM01',
      };
    }
  } catch (e) {
    return {
      success: false,
      error: 'Amount must be a positive integer',
      code: 'AM01',
    };
  }

  // Extract currency
  const currency = parts[index++];
  if (!isValidCurrency(currency)) {
    return {
      success: false,
      error: 'Unsupported currency. Only NGN, USD, GBP, and GHS are supported',
      code: 'CU02',
    };
  }

  // Extract FROM keyword
  if (parts[index++].toUpperCase() !== 'FROM') {
    return {
      success: false,
      error: 'Missing required keyword: FROM',
      code: 'SY01',
    };
  }

  // Extract ACCOUNT keyword
  if (parts[index++].toUpperCase() !== 'ACCOUNT') {
    return {
      success: false,
      error: 'Missing required keyword: ACCOUNT',
      code: 'SY01',
    };
  }

  // Extract debit account ID
  const debitAccount = parts[index++];

  // Validate account ID format
  if (!isValidAccountId(debitAccount)) {
    return {
      success: false,
      error: 'Invalid account ID format',
      code: 'AC04',
    };
  }

  // Extract FOR keyword
  if (parts[index++].toUpperCase() !== 'FOR') {
    return {
      success: false,
      error: 'Missing required keyword: FOR',
      code: 'SY01',
    };
  }

  // Extract CREDIT keyword
  if (parts[index++].toUpperCase() !== 'CREDIT') {
    return {
      success: false,
      error: 'Missing required keyword: CREDIT',
      code: 'SY01',
    };
  }

  // Extract TO keyword
  if (parts[index++].toUpperCase() !== 'TO') {
    return {
      success: false,
      error: 'Missing required keyword: TO',
      code: 'SY01',
    };
  }

  // Extract ACCOUNT keyword
  if (parts[index++].toUpperCase() !== 'ACCOUNT') {
    return {
      success: false,
      error: 'Missing required keyword: ACCOUNT',
      code: 'SY01',
    };
  }

  // Extract credit account ID
  const creditAccount = parts[index++];

  // Validate account ID format
  if (!isValidAccountId(creditAccount)) {
    return {
      success: false,
      error: 'Invalid account ID format',
      code: 'AC04',
    };
  }

  // Check for optional ON date
  let executeBy = null;
  if (index < parts.length && parts[index].toUpperCase() === 'ON') {
    index++;
    if (index >= parts.length) {
      return {
        success: false,
        error: 'Date required after ON keyword',
        code: 'SY01',
      };
    }

    const dateStr = parts[index++];
    if (!isValidDateFormat(dateStr)) {
      return {
        success: false,
        error: 'Invalid date format',
        code: 'DT01',
      };
    }
    executeBy = dateStr;
  }

  // Ensure we've consumed all parts
  if (index < parts.length) {
    return {
      success: false,
      error: 'Unexpected tokens at the end of instruction',
      code: 'SY03',
    };
  }

  return {
    success: true,
    type: 'DEBIT',
    amount,
    currency,
    debitAccount,
    creditAccount,
    executeBy,
  };
}

// Function to parse CREDIT instruction format: "CREDIT [amount] [currency] TO ACCOUNT [account_id] FOR DEBIT FROM ACCOUNT [account_id] [ON [date]]"
function parseCreditInstruction(instruction) {
  const parts = instruction.split(' ');
  if (parts.length < 8) {
    // Minimum: CREDIT amount currency TO ACCOUNT id FOR DEBIT FROM ACCOUNT id
    return {
      success: false,
      error: 'Malformed instruction: insufficient parts',
      code: 'SY03',
    };
  }

  // Extract CREDIT keyword
  let index = 0;
  if (parts[index].toUpperCase() !== 'CREDIT') {
    return {
      success: false,
      error: 'Expected CREDIT keyword',
      code: 'SY02',
    };
  }
  index++;

  // Extract amount
  const amountStr = parts[index++];
  let amount;
  try {
    amount = parseInt(amountStr, 10);
    if (Number.isNaN(amount) || amount <= 0) {
      return {
        success: false,
        error: 'Amount must be a positive integer',
        code: 'AM01',
      };
    }
  } catch (e) {
    return {
      success: false,
      error: 'Amount must be a positive integer',
      code: 'AM01',
    };
  }

  // Extract currency
  const currency = parts[index++];
  if (!isValidCurrency(currency)) {
    return {
      success: false,
      error: 'Unsupported currency. Only NGN, USD, GBP, and GHS are supported',
      code: 'CU02',
    };
  }

  // Extract TO keyword
  if (parts[index++].toUpperCase() !== 'TO') {
    return {
      success: false,
      error: 'Missing required keyword: TO',
      code: 'SY01',
    };
  }

  // Extract ACCOUNT keyword
  if (parts[index++].toUpperCase() !== 'ACCOUNT') {
    return {
      success: false,
      error: 'Missing required keyword: ACCOUNT',
      code: 'SY01',
    };
  }

  // Extract credit account ID
  const creditAccount = parts[index++];

  // Validate account ID format
  if (!isValidAccountId(creditAccount)) {
    return {
      success: false,
      error: 'Invalid account ID format',
      code: 'AC04',
    };
  }

  // Extract FOR keyword
  if (parts[index++].toUpperCase() !== 'FOR') {
    return {
      success: false,
      error: 'Missing required keyword: FOR',
      code: 'SY01',
    };
  }

  // Extract DEBIT keyword
  if (parts[index++].toUpperCase() !== 'DEBIT') {
    return {
      success: false,
      error: 'Missing required keyword: DEBIT',
      code: 'SY01',
    };
  }

  // Extract FROM keyword
  if (parts[index++].toUpperCase() !== 'FROM') {
    return {
      success: false,
      error: 'Missing required keyword: FROM',
      code: 'SY01',
    };
  }

  // Extract ACCOUNT keyword
  if (parts[index++].toUpperCase() !== 'ACCOUNT') {
    return {
      success: false,
      error: 'Missing required keyword: ACCOUNT',
      code: 'SY01',
    };
  }

  // Extract debit account ID
  const debitAccount = parts[index++];

  // Validate account ID format
  if (!isValidAccountId(debitAccount)) {
    return {
      success: false,
      error: 'Invalid account ID format',
      code: 'AC04',
    };
  }

  // Check for optional ON date
  let executeBy = null;
  if (index < parts.length && parts[index].toUpperCase() === 'ON') {
    index++;
    if (index >= parts.length) {
      return {
        success: false,
        error: 'Date required after ON keyword',
        code: 'SY01',
      };
    }

    const dateStr = parts[index++];
    if (!isValidDateFormat(dateStr)) {
      return {
        success: false,
        error: 'Invalid date format',
        code: 'DT01',
      };
    }
    executeBy = dateStr;
  }

  // Ensure we've consumed all parts
  if (index < parts.length) {
    return {
      success: false,
      error: 'Unexpected tokens at the end of instruction',
      code: 'SY03',
    };
  }

  return {
    success: true,
    type: 'CREDIT',
    amount,
    currency,
    debitAccount,
    creditAccount,
    executeBy,
  };
}

// Function to parse the instruction string
function parseInstruction(instruction) {
  // Convert instruction to uppercase for case-insensitive matching
  const upperInstruction = instruction.toUpperCase();

  // Try DEBIT format first
  if (upperInstruction.startsWith('DEBIT ')) {
    return parseDebitInstruction(instruction);
  }
  // Try CREDIT format next
  if (upperInstruction.startsWith('CREDIT ')) {
    return parseCreditInstruction(instruction);
  }
  // If neither format matches, return error

  return {
    success: false,
    error: 'Malformed instruction: unable to parse keywords',
    code: 'SY03',
  };
}

// Function to validate the parsed instruction against business rules
function validateInstruction(
  accounts,
  type,
  amount,
  currency,
  debitAccount,
  creditAccount,
  executeBy
) {
  // Find the debit and credit accounts in the accounts array
  const debitAcc = accounts.find((acc) => acc.id === debitAccount);
  const creditAcc = accounts.find((acc) => acc.id === creditAccount);

  // Check if debit and credit accounts are the same
  if (debitAccount === creditAccount) {
    // For same account error, return the account info if found
    if (debitAcc) {
      return {
        valid: false,
        reason: 'Debit and credit accounts cannot be the same',
        code: 'AC02',
        accounts: [
          {
            id: debitAcc.id,
            balance: debitAcc.balance,
            balance_before: debitAcc.balance,
            currency: debitAcc.currency.toUpperCase(),
          },
        ],
      };
    }
    return {
      valid: false,
      reason: 'Debit and credit accounts cannot be the same',
      code: 'AC02',
      accounts: [],
    };
  }

  // Check if both accounts exist
  if (!debitAcc) {
    return {
      valid: false,
      reason: `Account not found: ${debitAccount}`,
      code: 'AC03',
      accounts: accounts
        .filter((acc) => acc.id === creditAccount) // Include other account if it exists
        .map((acc) => ({
          id: acc.id,
          balance: acc.balance,
          balance_before: acc.balance,
          currency: acc.currency.toUpperCase(),
        })),
    };
  }

  if (!creditAcc) {
    return {
      valid: false,
      reason: `Account not found: ${creditAccount}`,
      code: 'AC03',
      accounts: accounts
        .filter((acc) => acc.id === debitAccount) // Include other account if it exists
        .map((acc) => ({
          id: acc.id,
          balance: acc.balance,
          balance_before: acc.balance,
          currency: acc.currency.toUpperCase(),
        })),
    };
  }

  // Check currency match
  if (
    debitAcc.currency.toUpperCase() !== currency.toUpperCase() ||
    creditAcc.currency.toUpperCase() !== currency.toUpperCase()
  ) {
    return {
      valid: false,
      reason: 'Account currency mismatch',
      code: 'CU01',
      accounts: accounts
        .filter((acc) => acc.id === debitAccount || acc.id === creditAccount)
        .map((acc) => ({
          id: acc.id,
          balance: acc.balance,
          balance_before: acc.balance,
          currency: acc.currency.toUpperCase(),
        })),
    };
  }

  // Check if debit account has sufficient funds
  if (debitAcc.balance < amount) {
    return {
      valid: false,
      reason: `Insufficient funds in debit account ${debitAccount}: has ${debitAcc.balance} ${currency.toUpperCase()}, needs ${amount} ${currency.toUpperCase()}`,
      code: 'AC01',
      accounts: accounts
        .filter((acc) => acc.id === debitAccount || acc.id === creditAccount)
        .map((acc) => ({
          id: acc.id,
          balance: acc.balance,
          balance_before: acc.balance,
          currency: acc.currency.toUpperCase(),
        })),
    };
  }

  // Validate date format if provided
  if (executeBy && !isValidDateFormat(executeBy)) {
    return {
      valid: false,
      reason: 'Invalid date format',
      code: 'DT01',
      accounts: [], // Will be populated by caller for account validation errors
    };
  }

  return { valid: true };
}

// Function to execute the transaction
async function executeTransaction(
  accounts,
  type,
  amount,
  currency,
  debitAccount,
  creditAccount,
  executeBy
) {
  // Deep clone the accounts to avoid modifying the original data directly
  const clonedAccounts = JSON.parse(JSON.stringify(accounts));

  // Find the debit and credit accounts
  const debitAccIndex = clonedAccounts.findIndex((acc) => acc.id === debitAccount);
  const creditAccIndex = clonedAccounts.findIndex((acc) => acc.id === creditAccount);

  if (debitAccIndex === -1 || creditAccIndex === -1) {
    return {
      status: 'failed',
      reason: 'Account not found during execution',
      code: 'AC03',
      accounts: [],
    };
  }

  const debitAcc = clonedAccounts[debitAccIndex];
  const creditAcc = clonedAccounts[creditAccIndex];

  // Store original balances
  const originalDebitBalance = debitAcc.balance;
  const originalCreditBalance = creditAcc.balance;

  // If executeBy date is provided, check if it's in the future
  if (executeBy) {
    const executeDate = new Date(executeBy);
    const today = new Date(); // Use UTC timezone for date comparison

    // Compare only the date portion, ignoring time
    const executeDateUTC = new Date(
      executeDate.getUTCFullYear(),
      executeDate.getUTCMonth(),
      executeDate.getUTCDate()
    );
    const todayUTC = new Date(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

    if (executeDateUTC > todayUTC) {
      // Future date - return pending status without modifying balances
      // Return accounts in the same order as in the request
      return {
        status: 'pending',
        reason: 'Transaction scheduled for future execution',
        code: 'AP02',
        accounts: accounts
          .filter((acc) => acc.id === debitAccount || acc.id === creditAccount)
          .map((acc) => ({
            id: acc.id,
            balance: acc.balance, // unchanged
            balance_before: acc.balance,
            currency: acc.currency.toUpperCase(),
          })),
      };
    }
  }

  // Execute the transaction by modifying balances
  debitAcc.balance -= amount;
  creditAcc.balance += amount;

  // Return successful response with updated balances
  // Return accounts in the same order as in the request
  return {
    status: 'successful',
    reason: 'Transaction executed successfully',
    code: 'AP00',
    accounts: accounts
      .filter((acc) => acc.id === debitAccount || acc.id === creditAccount)
      .map((acc) => {
        if (acc.id === debitAccount) {
          return {
            id: acc.id,
            balance: debitAcc.balance,
            balance_before: originalDebitBalance,
            currency: acc.currency.toUpperCase(),
          };
        }
        return {
          id: acc.id,
          balance: creditAcc.balance,
          balance_before: originalCreditBalance,
          currency: acc.currency.toUpperCase(),
        };
      }),
  };
}

// Main function to process payment instructions
async function processPaymentInstruction(accounts, instruction) {
  // Initialize response object
  const response = {
    type: null,
    amount: null,
    currency: null,
    debit_account: null,
    credit_account: null,
    execute_by: null,
    status: 'failed',
    status_reason: '',
    status_code: 'SY03',
    accounts: [],
  };

  // If instruction is not provided, return error
  if (!instruction || typeof instruction !== 'string') {
    response.status_reason = 'Instruction is required and must be a string';
    return response;
  }

  // Parse the instruction
  const parseResult = parseInstruction(instruction.trim());

  if (!parseResult.success) {
    response.status_reason = parseResult.error;
    response.status_code = parseResult.code || 'SY03';
    return response;
  }

  // Extract parsed values
  const { type, amount, currency, debitAccount, creditAccount, executeBy } = parseResult;
  response.type = type;
  response.amount = amount;
  response.currency = currency.toUpperCase();
  response.debit_account = debitAccount;
  response.credit_account = creditAccount;
  response.execute_by = executeBy;

  // Validation checks
  const validation = validateInstruction(
    accounts,
    type,
    amount,
    currency,
    debitAccount,
    creditAccount,
    executeBy
  );
  if (!validation.valid) {
    response.status_reason = validation.reason;
    response.status_code = validation.code;
    // Include accounts in response for certain validation failures
    if (validation.accounts && validation.accounts.length > 0) {
      response.accounts = validation.accounts;
    } else if (validation.code === 'AC02') {
      // For same account error, return the account info
      const debitAcc = accounts.find((acc) => acc.id === debitAccount);
      const creditAcc = accounts.find((acc) => acc.id === creditAccount);
      if (debitAcc) {
        response.accounts = [
          {
            id: debitAcc.id,
            balance: debitAcc.balance,
            balance_before: debitAcc.balance,
            currency: debitAcc.currency.toUpperCase(),
          },
        ];
      } else if (creditAcc) {
        response.accounts = [
          {
            id: creditAcc.id,
            balance: creditAcc.balance,
            balance_before: creditAcc.balance,
            currency: creditAcc.currency.toUpperCase(),
          },
        ];
      }
    } else if (validation.code === 'AC03') {
      // For account not found, return existing account info
      response.accounts = accounts
        .filter((acc) => acc.id === debitAccount || acc.id === creditAccount)
        .map((acc) => ({
          id: acc.id,
          balance: acc.balance,
          balance_before: acc.balance,
          currency: acc.currency.toUpperCase(),
        }));
    }
    return response;
  }

  // Execute the transaction
  const execution = await executeTransaction(
    accounts,
    type,
    amount,
    currency,
    debitAccount,
    creditAccount,
    executeBy
  );

  // Update response with execution result
  response.status = execution.status;
  response.status_reason = execution.reason;
  response.status_code = execution.code;
  response.accounts = execution.accounts;

  return response;
}

module.exports = createHandler({
  path: '/payment-instructions',
  method: 'post',
  middlewares: [],
  async handler(rc, helpers) {
    const { accounts, instruction } = rc.body;

    // Initialize response object with default values
    const response = {
      type: null,
      amount: null,
      currency: null,
      debit_account: null,
      credit_account: null,
      execute_by: null,
      status: 'failed',
      status_reason: '',
      status_code: 'SY03',
      accounts: [],
    };

    try {
      // Call the payment instruction processing function
      const result = await processPaymentInstruction(accounts, instruction);

      // Merge the result with the response object
      Object.assign(response, result);
    } catch (error) {
      // Handle any unexpected errors
      response.status = 'failed';
      response.status_reason = 'An unexpected error occurred';
      response.status_code = 'SY03';
    }

    // Determine the appropriate HTTP status code
    const httpStatus =
      response.status === 'failed'
        ? helpers.http_statuses.HTTP_400_BAD_REQUEST
        : helpers.http_statuses.HTTP_200_OK;

    return {
      status: httpStatus,
      data: response,
    };
  },
});
