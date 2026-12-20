import { OperatorController } from "./operator.controller";
import express from "express"

const router =express.Router();



router.get('/',OperatorController.getAllOperators); 
router.post('/',OperatorController.createOperator);
router.get("/:id",OperatorController.getOperatorById);

export const OperatorRoutes =router;

