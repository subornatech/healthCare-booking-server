
import { IOperator } from "./operator.interface";
import { Operator } from "./operator.model";

// Get all operators
const getAllOperators = async () => {
  const operators = await Operator.find();
  return operators;
};

// Create a new operator
const createOperator = async (payload: IOperator) => {
  // Check existing operator
  const existingOperator = await Operator.findOne({
    $or: [
      { userId: payload.userId },
      { email: payload.email },
      { phone: payload.phone },
    ],
  });

  if (existingOperator) {
    throw new Error("Operator with this userId, email, or phone already exists");
  }

  const operator = await Operator.create(payload);
  return operator;
};

// Get operator by ID
const getOperatorById = async (id: string) => {
  const operator = await Operator.findById(id);

  if (!operator) {
    throw new Error(`Operator with ID ${id} not found`);
  }

  return operator;
};

export const OperatorService = {
  getAllOperators,
  createOperator,
  getOperatorById,
};
